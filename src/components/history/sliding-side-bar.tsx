"use client";

import React, {
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";

import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  MapPin,
  Clock,
  Navigation,
  X,
  Calendar,
  Download,
  FileSpreadsheet,
  FileText,
  Loader2,
  Route,
  MapPinOff,
} from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { DeviceHistoryItem } from "@/data/sampleData";
import { reverseGeocodeMapTiler } from "@/hooks/useReverseGeocoding";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "../ui/tooltip";
import { useExport } from "@/hooks/useExport";
import { calculateDistance } from "@/util/calculate-distance";
import { toast } from "sonner";

interface TripsSidebarProps {
  trips: DeviceHistoryItem[][];
  selectedTripIndex: number | null;
  onTripSelect: (tripIndex: number) => void;
  onOverallSelect: () => void;
  isOpen: boolean;
  onClose: () => void;
  fromDate: string | null;
  toDate: string | null;
  selectedVehicle: string | null;
  selectedVehicleImei?: string | null;
  showStopsOnMap: boolean;
  onToggleStops: () => void;
  derivedStops: DerivedStop[];
  activeStopId?: number | null;
  onStopSelect?: (stopId: number | null) => void;
  stopAddressMap: Record<number, string>;
  setStopAddressMap: React.Dispatch<
    React.SetStateAction<Record<number, string>>
  >;
}

interface DerivedStop {
  id: number;
  startTime: string;
  endTime: string;
  duration: string;
  distanceFromPrev: number;
  lat: number;
  lng: number;
}

const UTC_DATE_OPTIONS: Intl.DateTimeFormatOptions = {
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
  timeZone: "UTC",
};

const UTC_TIME_OPTIONS: Intl.DateTimeFormatOptions = {
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  hour12: true,
  timeZone: "UTC",
};

const UTC_DATETIME_OPTIONS: Intl.DateTimeFormatOptions = {
  ...UTC_DATE_OPTIONS,
  ...UTC_TIME_OPTIONS,
};

/** Run async tasks in small batches to avoid flooding reverse-geocoding endpoints. */
async function mapInBatches<T, R>(
  items: T[],
  batchSize: number,
  fn: (item: T, index: number) => Promise<R>
): Promise<R[]> {
  const results: R[] = [];
  for (let i = 0; i < items.length; i += batchSize) {
    const chunk = items.slice(i, i + batchSize);
    const chunkResults = await Promise.all(
      chunk.map((item, offset) => fn(item, i + offset))
    );
    results.push(...chunkResults);
  }
  return results;
}

const TripsSidebar: React.FC<TripsSidebarProps> = ({
  trips,
  selectedTripIndex,
  onTripSelect,
  onOverallSelect,
  isOpen,
  onClose,
  fromDate,
  toDate,
  selectedVehicle,
  selectedVehicleImei,
  showStopsOnMap,
  onToggleStops,
  derivedStops,
  activeStopId,
  onStopSelect,
  stopAddressMap,
  setStopAddressMap,
}) => {
  const fetchedStopRef = useRef<Set<number>>(new Set());
  const [activeTab, setActiveTab] = useState<"trip" | "stops">("trip");
  const [isExporting, setIsExporting] = useState(false);
  const { exportToPDF, exportToExcel } = useExport();

  const [tripAddressMap, setTripAddressMap] = useState<
    Record<number, { start: string; end: string }>
  >({});
  const fetchedTripRef = useRef<Set<number>>(new Set());

  // Close drawer on Escape key
  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isOpen, onClose]);

  /* -------------------- Trip summaries -------------------- */
  const tripSummaries = useMemo(() => {
    return trips.map((trip, index) => {
      const start = trip[0];
      const end = trip[trip.length - 1];

      const maxSpeed = Math.max(...trip.map((p) => p.speed || 0));
      const avgSpeed =
        trip.reduce((sum, p) => sum + (p.speed || 0), 0) / trip.length;

      let distanceKm = 0;
      if (
        typeof end?.attributes?.totalDistance === "number" &&
        typeof start?.attributes?.totalDistance === "number" &&
        end.attributes.totalDistance >= start.attributes.totalDistance
      ) {
        distanceKm =
          (end.attributes.totalDistance - start.attributes.totalDistance) /
          1000;
      } else {
        let totalM = 0;
        for (let i = 1; i < trip.length; i++) {
          totalM += calculateDistance(
            trip[i - 1].latitude,
            trip[i - 1].longitude,
            trip[i].latitude,
            trip[i].longitude
          );
        }
        distanceKm = totalM / 1000;
      }

      return {
        id: index,
        startTime: start.createdAt,
        endTime: end.createdAt,
        startLat: start.latitude,
        startLng: start.longitude,
        endLat: end.latitude,
        endLng: end.longitude,
        duration:
          new Date(end.createdAt).getTime() -
          new Date(start.createdAt).getTime(),
        distanceKm,
        maxSpeed,
        avgSpeed,
      };
    });
  }, [trips]);

  /* -------------------- Reset & Reverse Geocode for Trips & Stops -------------------- */
  useEffect(() => {
    fetchedTripRef.current.clear();
    setTripAddressMap({});
  }, [trips]);

  useEffect(() => {
    fetchedStopRef.current.clear();
  }, [derivedStops]);

  useEffect(() => {
    let cancelled = false;
    tripSummaries.forEach((trip) => {
      if (fetchedTripRef.current.has(trip.id)) return;
      fetchedTripRef.current.add(trip.id);

      Promise.all([
        reverseGeocodeMapTiler(trip.startLat, trip.startLng),
        reverseGeocodeMapTiler(trip.endLat, trip.endLng),
      ])
        .then(([startAddr, endAddr]) => {
          if (cancelled) return;
          setTripAddressMap((prev) => ({
            ...prev,
            [trip.id]: { start: startAddr, end: endAddr },
          }));
        })
        .catch(() => {
          if (cancelled) return;
          setTripAddressMap((prev) => ({
            ...prev,
            [trip.id]: {
              start: `${trip.startLat.toFixed(4)}, ${trip.startLng.toFixed(4)}`,
              end: `${trip.endLat.toFixed(4)}, ${trip.endLng.toFixed(4)}`,
            },
          }));
        });
    });
    return () => {
      cancelled = true;
    };
  }, [tripSummaries]);

  useEffect(() => {
    let cancelled = false;
    derivedStops.forEach((stop) => {
      if (stopAddressMap[stop.id]) return;
      if (fetchedStopRef.current.has(stop.id)) return;

      fetchedStopRef.current.add(stop.id);

      reverseGeocodeMapTiler(stop.lat, stop.lng)
        .then((address) => {
          if (cancelled) return;
          setStopAddressMap((prev) => ({
            ...prev,
            [stop.id]: address,
          }));
        })
        .catch(() => {
          if (cancelled) return;
          setStopAddressMap((prev) => ({
            ...prev,
            [stop.id]: "Address not available",
          }));
        });
    });
    return () => {
      cancelled = true;
    };
  }, [derivedStops, stopAddressMap, setStopAddressMap]);

  /* -------------------- Helpers -------------------- */
  const formatDuration = (ms: number) => {
    if (!ms || ms < 0) return "0m";
    const minutes = Math.floor(ms / 60000);
    const hours = Math.floor(minutes / 60);
    return hours ? `${hours}h ${minutes % 60}m` : `${minutes}m`;
  };

  const formatDateRangeDisplay = (from: string | null, to: string | null) => {
    if (!from || !to) return "N/A";
    const formatDate = (str: string) => {
      const d = new Date(str);
      if (isNaN(d.getTime())) return str;
      return d.toLocaleDateString("en-GB", UTC_DATE_OPTIONS);
    };
    const formattedFrom = formatDate(from);
    const formattedTo = formatDate(to);
    return formattedFrom === formattedTo
      ? formattedFrom
      : `${formattedFrom} – ${formattedTo}`;
  };

  /* -------------------- Non-Blocking Export Handler -------------------- */
  const handleExport = async (
    type: "trip" | "stops",
    format: "excel" | "pdf"
  ) => {
    if (isExporting) return;

    try {
      setIsExporting(true);

      const vehName = selectedVehicle || "N/A";
      const imeiNo = selectedVehicleImei || "N/A";

      if (type === "trip") {
        if (!tripSummaries.length) {
          toast.warning("No trip data available to export");
          return;
        }
        toast.info("Preparing trip report...");
        // Yield to event loop so loading spinner & toast paint immediately
        await new Promise((resolve) => setTimeout(resolve, 0));

        const enrichedTripData = await mapInBatches(
          tripSummaries,
          5,
          async (trip) => {
            let startAddr = tripAddressMap[trip.id]?.start;
            let endAddr = tripAddressMap[trip.id]?.end;

            if (!startAddr || startAddr === "Loading...") {
              try {
                startAddr = await reverseGeocodeMapTiler(
                  trip.startLat,
                  trip.startLng
                );
              } catch {
                startAddr = `${trip.startLat.toFixed(4)}, ${trip.startLng.toFixed(4)}`;
              }
            }
            if (!endAddr || endAddr === "Loading...") {
              try {
                endAddr = await reverseGeocodeMapTiler(
                  trip.endLat,
                  trip.endLng
                );
              } catch {
                endAddr = `${trip.endLat.toFixed(4)}, ${trip.endLng.toFixed(4)}`;
              }
            }

            return {
              tripNo: `Trip ${trip.id + 1}`,
              vehicle: vehName,
              imei: imeiNo,
              startTime: new Date(trip.startTime).toLocaleString(
                "en-GB",
                UTC_DATETIME_OPTIONS
              ),
              endTime: new Date(trip.endTime).toLocaleString(
                "en-GB",
                UTC_DATETIME_OPTIONS
              ),
              startAddress: startAddr || "-",
              startCoordinates: `${trip.startLat.toFixed(6)}, ${trip.startLng.toFixed(6)}`,
              endAddress: endAddr || "-",
              endCoordinates: `${trip.endLat.toFixed(6)}, ${trip.endLng.toFixed(6)}`,
              duration: formatDuration(trip.duration),
              distance: trip.distanceKm.toFixed(2),
              maxSpeed: `${trip.maxSpeed.toFixed(0)} km/h`,
              avgSpeed: `${trip.avgSpeed.toFixed(0)} km/h`,
            };
          }
        );

        const exportColumns = [
          { key: "tripNo", header: "Trip #" },
          { key: "vehicle", header: "Vehicle No" },
          { key: "imei", header: "IMEI No" },
          { key: "startTime", header: "Start Time" },
          { key: "startAddress", header: "Start Address" },
          { key: "startCoordinates", header: "Start Coordinates" },
          { key: "endTime", header: "End Time" },
          { key: "endAddress", header: "End Address" },
          { key: "endCoordinates", header: "End Coordinates" },
          { key: "duration", header: "Duration" },
          { key: "distance", header: "Distance (KM)" },
          { key: "maxSpeed", header: "Max Speed" },
          { key: "avgSpeed", header: "Avg Speed" },
        ];

        const title = `Trip Report - ${vehName}`;
        const metadata: Record<string, string> = {};
        if (vehName && vehName !== "N/A") metadata["Vehicle No"] = vehName;
        if (imeiNo && imeiNo !== "N/A") metadata["IMEI No"] = imeiNo;
        if (fromDate && toDate)
          metadata["Date Range"] = formatDateRangeDisplay(fromDate, toDate);

        if (format === "excel") {
          await exportToExcel(enrichedTripData, exportColumns, {
            title,
            metadata,
          });
        } else {
          await exportToPDF(enrichedTripData, exportColumns, {
            title,
            metadata,
          });
        }
      } else {
        if (!derivedStops.length) {
          toast.warning("No stop data available to export");
          return;
        }
        toast.info("Preparing stops report...");
        await new Promise((resolve) => setTimeout(resolve, 0));

        const enrichedStopData = await mapInBatches(
          derivedStops,
          5,
          async (stop, idx) => {
            let address = stopAddressMap[stop.id];
            if (!address || address === "Fetching address...") {
              try {
                address = await reverseGeocodeMapTiler(stop.lat, stop.lng);
              } catch {
                address = `${stop.lat.toFixed(4)}, ${stop.lng.toFixed(4)}`;
              }
            }

            return {
              stopNo: `Stop ${idx + 1}`,
              vehicle: vehName,
              imei: imeiNo,
              startTime: new Date(stop.startTime).toLocaleString(
                "en-GB",
                UTC_DATETIME_OPTIONS
              ),
              endTime: new Date(stop.endTime).toLocaleString(
                "en-GB",
                UTC_DATETIME_OPTIONS
              ),
              address: address || "-",
              coordinates: `${stop.lat.toFixed(6)}, ${stop.lng.toFixed(6)}`,
              duration: stop.duration,
              distanceFromPrev: `${stop.distanceFromPrev.toFixed(2)} km`,
            };
          }
        );

        const exportColumns = [
          { key: "stopNo", header: "Stop #" },
          { key: "vehicle", header: "Vehicle No" },
          { key: "imei", header: "IMEI No" },
          { key: "startTime", header: "Start Time" },
          { key: "endTime", header: "End Time" },
          { key: "address", header: "Address" },
          { key: "coordinates", header: "Coordinates" },
          { key: "duration", header: "Duration" },
          { key: "distanceFromPrev", header: "Dist From Prev" },
        ];

        const title = `Stops Report - ${vehName}`;
        const metadata: Record<string, string> = {};
        if (vehName && vehName !== "N/A") metadata["Vehicle No"] = vehName;
        if (imeiNo && imeiNo !== "N/A") metadata["IMEI No"] = imeiNo;
        if (fromDate && toDate)
          metadata["Date Range"] = formatDateRangeDisplay(fromDate, toDate);

        if (format === "excel") {
          await exportToExcel(enrichedStopData, exportColumns, {
            title,
            metadata,
          });
        } else {
          await exportToPDF(enrichedStopData, exportColumns, {
            title,
            metadata,
          });
        }
      }
    } catch (err: any) {
      console.error("Export error:", err);
      toast.error(`Export failed: ${err?.message || "Unknown error"}`);
    } finally {
      setIsExporting(false);
    }
  };

  /* -------------------- UI -------------------- */
  return (
    <>
      {/* Backdrop */}
      <div
        className={`fixed inset-0 z-[9998] bg-black/25 backdrop-blur-[1px] transition-opacity duration-300 ${
          isOpen
            ? "opacity-100 pointer-events-auto"
            : "opacity-0 pointer-events-none"
        }`}
        onClick={onClose}
        aria-hidden="true"
      />

      {/* Sliding Drawer */}
      <div
        className={`fixed top-12 right-0 h-[calc(100vh-4rem)] w-80 sm:w-[340px] bg-background border-l border-border/80 shadow-2xl z-[9999]
        transition-transform duration-300 ease-out ${
          isOpen ? "translate-x-0" : "translate-x-full"
        }`}
      >
        <Card className="h-full border-0 rounded-none flex flex-col bg-background">
          <Tabs
            value={activeTab}
            onValueChange={(v) => setActiveTab(v as "trip" | "stops")}
            className="h-full flex flex-col"
          >
            <CardHeader className="space-y-3 pb-3 border-b border-border/60">
              <div className="flex justify-between items-center">
                <CardTitle className="flex items-center gap-2 text-base font-semibold">
                  <div className="p-1.5 rounded-md bg-primary/10 text-primary">
                    <Navigation className="w-4 h-4" />
                  </div>
                  <span>Trips &amp; Stops</span>
                </CardTitle>

                <div className="flex items-center gap-1.5">
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <Button
                        variant="outline"
                        size="sm"
                        disabled={isExporting}
                        className="h-8 gap-1.5 text-xs font-medium cursor-pointer shadow-xs hover:bg-accent"
                      >
                        {isExporting ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin text-primary" />
                        ) : (
                          <Download className="w-3.5 h-3.5 text-primary" />
                        )}
                        <span>{isExporting ? "Exporting..." : "Export"}</span>
                      </Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent
                      align="end"
                      className="w-52 z-[10000]"
                    >
                      <DropdownMenuItem
                        onClick={() => handleExport("trip", "excel")}
                        className="cursor-pointer font-medium"
                      >
                        <FileSpreadsheet className="w-4 h-4 mr-2 text-emerald-600" />
                        Trip Report (Excel)
                      </DropdownMenuItem>
                      <DropdownMenuItem
                        onClick={() => handleExport("trip", "pdf")}
                        className="cursor-pointer font-medium"
                      >
                        <FileText className="w-4 h-4 mr-2 text-rose-600" />
                        Trip Report (PDF)
                      </DropdownMenuItem>
                      <DropdownMenuSeparator />
                      <DropdownMenuItem
                        onClick={() => handleExport("stops", "excel")}
                        className="cursor-pointer font-medium"
                      >
                        <FileSpreadsheet className="w-4 h-4 mr-2 text-emerald-600" />
                        Stops Report (Excel)
                      </DropdownMenuItem>
                      <DropdownMenuItem
                        onClick={() => handleExport("stops", "pdf")}
                        className="cursor-pointer font-medium"
                      >
                        <FileText className="w-4 h-4 mr-2 text-rose-600" />
                        Stops Report (PDF)
                      </DropdownMenuItem>
                    </DropdownMenuContent>
                  </DropdownMenu>

                  <TooltipProvider delayDuration={150}>
                    <Tooltip>
                      <TooltipTrigger asChild>
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={onClose}
                          className="h-8 w-8 p-0 cursor-pointer rounded-full hover:bg-muted"
                          aria-label="Close sidebar"
                        >
                          <X className="w-4 h-4" />
                        </Button>
                      </TooltipTrigger>
                      <TooltipContent side="left" className="z-[10001]">
                        Close sidebar
                      </TooltipContent>
                    </Tooltip>
                  </TooltipProvider>
                </div>
              </div>

              <div className="flex items-center justify-between gap-2">
                <TabsList className="relative grid grid-cols-2 flex-1 rounded-full bg-muted p-1">
                  {/* Sliding pill */}
                  <div
                    className={`absolute inset-y-1 w-[calc(50%-0.25rem)] rounded-full bg-background shadow-sm transition-all duration-300 ease-[cubic-bezier(0.34,1.56,0.64,1)] ${
                      activeTab === "stops"
                        ? "left-[calc(50%+0.125rem)]"
                        : "left-1"
                    }`}
                  />

                  <TabsTrigger
                    value="trip"
                    onClick={() => setActiveTab("trip")}
                    className="relative z-10 rounded-full data-[state=active]:text-primary data-[state=inactive]:text-muted-foreground transition-colors duration-200 cursor-pointer text-xs font-medium"
                  >
                    Trips ({tripSummaries.length})
                  </TabsTrigger>

                  <TabsTrigger
                    value="stops"
                    onClick={() => setActiveTab("stops")}
                    className="relative z-10 rounded-full data-[state=active]:text-primary data-[state=inactive]:text-muted-foreground transition-colors duration-200 cursor-pointer text-xs font-medium"
                  >
                    Stops ({derivedStops.length})
                  </TabsTrigger>
                </TabsList>

                <TooltipProvider>
                  <Tooltip>
                    <TooltipTrigger asChild>
                      <Button
                        variant={showStopsOnMap ? "destructive" : "outline"}
                        size="sm"
                        className="cursor-pointer transition-all duration-200 rounded-full text-xs h-8 px-3 shrink-0"
                        onClick={onToggleStops}
                      >
                        {showStopsOnMap ? "Hide Stops" : "Stoppages"}
                      </Button>
                    </TooltipTrigger>
                    <TooltipContent
                      side="top"
                      className="bg-slate-900 text-white font-medium text-xs rounded-md px-2.5 py-1.5 shadow-lg z-[10001]"
                    >
                      <p>
                        {showStopsOnMap
                          ? "Hide stop markers on map"
                          : "Show stop markers on map"}
                      </p>
                    </TooltipContent>
                  </Tooltip>
                </TooltipProvider>
              </div>

              <TooltipProvider delayDuration={150}>
                <Tooltip>
                  <TooltipTrigger asChild>
                    <Button
                      variant={selectedTripIndex === null ? "default" : "outline"}
                      className="w-full cursor-pointer text-xs h-8.5 font-medium transition-all"
                      onClick={onOverallSelect}
                    >
                      <Route className="w-3.5 h-3.5 mr-1.5" />
                      Overall Playback
                    </Button>
                  </TooltipTrigger>
                  <TooltipContent side="bottom" className="z-[10001]">
                    Play all trips combined on the map
                  </TooltipContent>
                </Tooltip>
              </TooltipProvider>
            </CardHeader>

            <CardContent className="flex-1 overflow-y-auto pt-3 space-y-2.5">
              {/* TRIPS TAB */}
              <TabsContent value="trip" className="mt-0 space-y-2.5">
                {tripSummaries.length ? (
                  <>
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <Button
                          variant="outline"
                          size="sm"
                          disabled={isExporting}
                          className="w-full h-8 gap-1.5 text-xs font-medium cursor-pointer border-dashed border-primary/40 text-primary hover:bg-primary/5"
                        >
                          {isExporting ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <Download className="w-3.5 h-3.5" />
                          )}
                          <span>
                            {isExporting
                              ? "Generating Report..."
                              : "Download Trip Report"}
                          </span>
                        </Button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent
                        align="end"
                        className="w-48 z-[10000]"
                      >
                        <DropdownMenuItem
                          onClick={() => handleExport("trip", "excel")}
                          className="cursor-pointer"
                        >
                          <FileSpreadsheet className="w-4 h-4 mr-2 text-emerald-600" />
                          Excel Format (.xlsx)
                        </DropdownMenuItem>
                        <DropdownMenuItem
                          onClick={() => handleExport("trip", "pdf")}
                          className="cursor-pointer"
                        >
                          <FileText className="w-4 h-4 mr-2 text-rose-600" />
                          PDF Format (.pdf)
                        </DropdownMenuItem>
                      </DropdownMenuContent>
                    </DropdownMenu>

                    {tripSummaries.map((trip, index) => {
                      const isSelected = selectedTripIndex === index;
                      return (
                        <Card
                          key={trip.id}
                          onClick={() => onTripSelect(index)}
                          className={`cursor-pointer p-3 rounded-xl border transition-all duration-200 ${
                            isSelected
                              ? "border-primary bg-primary/5 ring-1 ring-primary/20 shadow-sm"
                              : "border-border/70 hover:border-primary/50 hover:shadow-sm bg-card"
                          }`}
                        >
                          <div className="flex justify-between items-center">
                            <Badge
                              variant={isSelected ? "default" : "secondary"}
                              className="text-[11px] font-semibold"
                            >
                              Trip {index + 1}
                            </Badge>
                            <Badge
                              variant="outline"
                              className="text-[11px] font-mono bg-muted/40"
                            >
                              {formatDuration(trip.duration)}
                            </Badge>
                          </div>

                          <div className="space-y-2 mt-2.5">
                            <div className="flex items-center justify-between text-[11px] text-muted-foreground">
                              <span className="flex items-center gap-1.5">
                                <Calendar className="w-3 h-3 shrink-0" />
                                {new Date(trip.startTime).toLocaleDateString(
                                  "en-GB",
                                  UTC_DATE_OPTIONS
                                )}
                              </span>
                              <span className="flex items-center gap-1">
                                <Clock className="w-3 h-3 shrink-0" />
                                {new Date(trip.startTime).toLocaleTimeString(
                                  "en-GB",
                                  UTC_TIME_OPTIONS
                                )}{" "}
                                –{" "}
                                {new Date(trip.endTime).toLocaleTimeString(
                                  "en-GB",
                                  UTC_TIME_OPTIONS
                                )}
                              </span>
                            </div>

                            {/* Timeline Start -> End */}
                            <div className="relative pl-4 space-y-2 text-xs text-muted-foreground">
                              <div className="absolute left-[5px] top-2 bottom-2 w-[1.5px] bg-border" />
                              <div className="relative flex items-start gap-1.5">
                                <span className="absolute -left-[15px] top-1 w-2.5 h-2.5 rounded-full bg-emerald-500 ring-2 ring-background" />
                                <span className="leading-snug line-clamp-2 text-foreground/85">
                                  {tripAddressMap[index]?.start ??
                                    stopAddressMap[index] ??
                                    "Fetching start address..."}
                                </span>
                              </div>
                              <div className="relative flex items-start gap-1.5">
                                <span className="absolute -left-[15px] top-1 w-2.5 h-2.5 rounded-full bg-rose-500 ring-2 ring-background" />
                                <span className="leading-snug line-clamp-2 text-foreground/85">
                                  {tripAddressMap[index]?.end ??
                                    stopAddressMap[index] ??
                                    "Fetching end address..."}
                                </span>
                              </div>
                            </div>

                            <div className="grid grid-cols-3 gap-1.5 pt-2 border-t border-border/60 text-[11px]">
                              <div className="bg-muted/40 rounded-md px-2 py-1 text-center">
                                <span className="block text-[10px] text-muted-foreground">
                                  Distance
                                </span>
                                <span className="font-semibold text-foreground">
                                  {trip.distanceKm.toFixed(2)} km
                                </span>
                              </div>
                              <div className="bg-muted/40 rounded-md px-2 py-1 text-center">
                                <span className="block text-[10px] text-muted-foreground">
                                  Max Speed
                                </span>
                                <span className="font-semibold text-foreground">
                                  {trip.maxSpeed.toFixed(0)} km/h
                                </span>
                              </div>
                              <div className="bg-muted/40 rounded-md px-2 py-1 text-center">
                                <span className="block text-[10px] text-muted-foreground">
                                  Avg Speed
                                </span>
                                <span className="font-semibold text-foreground">
                                  {trip.avgSpeed.toFixed(0)} km/h
                                </span>
                              </div>
                            </div>
                          </div>
                        </Card>
                      );
                    })}
                  </>
                ) : (
                  <div className="flex flex-col items-center justify-center py-12 text-center text-muted-foreground">
                    <div className="p-3 rounded-full bg-muted/60 mb-3">
                      <Route className="w-6 h-6 text-muted-foreground/70" />
                    </div>
                    <p className="text-sm font-medium text-foreground/80">
                      No trips detected
                    </p>
                    <p className="text-xs mt-1 max-w-[200px]">
                      Generate history playback for a vehicle to inspect its trips.
                    </p>
                  </div>
                )}
              </TabsContent>

              {/* STOPS TAB */}
              <TabsContent value="stops" className="mt-0 space-y-2.5">
                {derivedStops.length ? (
                  <>
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <Button
                          variant="outline"
                          size="sm"
                          disabled={isExporting}
                          className="w-full h-8 gap-1.5 text-xs font-medium cursor-pointer border-dashed border-primary/40 text-primary hover:bg-primary/5"
                        >
                          {isExporting ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <Download className="w-3.5 h-3.5" />
                          )}
                          <span>
                            {isExporting
                              ? "Generating Report..."
                              : "Download Stops Report"}
                          </span>
                        </Button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent
                        align="end"
                        className="w-48 z-[10000]"
                      >
                        <DropdownMenuItem
                          onClick={() => handleExport("stops", "excel")}
                          className="cursor-pointer"
                        >
                          <FileSpreadsheet className="w-4 h-4 mr-2 text-emerald-600" />
                          Excel Format (.xlsx)
                        </DropdownMenuItem>
                        <DropdownMenuItem
                          onClick={() => handleExport("stops", "pdf")}
                          className="cursor-pointer"
                        >
                          <FileText className="w-4 h-4 mr-2 text-rose-600" />
                          PDF Format (.pdf)
                        </DropdownMenuItem>
                      </DropdownMenuContent>
                    </DropdownMenu>

                    {derivedStops.map((stop, index) => {
                      const isActive = activeStopId === stop.id;
                      return (
                        <Card
                          key={stop.id}
                          className={`p-3 rounded-xl border cursor-pointer transition-all duration-200 ${
                            isActive
                              ? "border-red-500 bg-red-50/70 dark:bg-red-950/30 ring-1 ring-red-500/20 shadow-sm"
                              : "border-border/70 hover:border-red-300/80 hover:shadow-sm bg-card"
                          }`}
                          onClick={() => onStopSelect && onStopSelect(stop.id)}
                        >
                          <div className="flex justify-between items-start gap-2">
                            <Badge
                              variant="destructive"
                              className="text-[11px] font-semibold"
                            >
                              Stop {index + 1}
                            </Badge>
                            <div className="flex items-center gap-1.5 text-[10px] font-mono text-muted-foreground">
                              <span className="bg-muted/60 px-1.5 py-0.5 rounded">
                                {stop.distanceFromPrev.toFixed(2)} km
                              </span>
                              <span className="bg-red-100/80 dark:bg-red-950/50 text-red-700 dark:text-red-300 px-1.5 py-0.5 rounded font-semibold">
                                {stop.duration}
                              </span>
                            </div>
                          </div>

                          <div className="text-xs space-y-1.5 mt-2.5">
                            <div className="flex items-center justify-between text-[11px] text-muted-foreground">
                              <span className="flex items-center gap-1.5">
                                <Calendar className="w-3 h-3 shrink-0" />
                                {new Date(stop.startTime).toLocaleDateString(
                                  "en-GB",
                                  UTC_DATE_OPTIONS
                                )}
                              </span>
                              <span className="flex items-center gap-1">
                                <Clock className="w-3 h-3 shrink-0" />
                                {new Date(stop.startTime).toLocaleTimeString(
                                  "en-GB",
                                  UTC_TIME_OPTIONS
                                )}{" "}
                                –{" "}
                                {new Date(stop.endTime).toLocaleTimeString(
                                  "en-GB",
                                  UTC_TIME_OPTIONS
                                )}
                              </span>
                            </div>

                            <div className="flex items-start gap-1.5 text-muted-foreground pt-1 border-t border-border/50">
                              <MapPin className="w-3.5 h-3.5 mt-0.5 text-red-500 shrink-0" />
                              <span className="leading-snug line-clamp-2 text-foreground/85">
                                {stopAddressMap[stop.id] ??
                                  "Fetching address..."}
                              </span>
                            </div>
                          </div>
                        </Card>
                      );
                    })}
                  </>
                ) : (
                  <div className="flex flex-col items-center justify-center py-12 text-center text-muted-foreground">
                    <div className="p-3 rounded-full bg-muted/60 mb-3">
                      <MapPinOff className="w-6 h-6 text-muted-foreground/70" />
                    </div>
                    <p className="text-sm font-medium text-foreground/80">
                      No stops detected
                    </p>
                    <p className="text-xs mt-1 max-w-[200px]">
                      Stoppages between trips will appear here automatically.
                    </p>
                  </div>
                )}
              </TabsContent>
            </CardContent>
          </Tabs>
        </Card>
      </div>
    </>
  );
};

export default TripsSidebar;
