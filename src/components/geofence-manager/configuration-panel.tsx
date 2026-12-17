"use client";

import React, { useEffect, useMemo, useRef } from "react";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { Save, ExternalLink } from "lucide-react";
import { Branch, Geofence, Route, School } from "@/interface/modal";
import { useRouteDropdown } from "@/hooks/useDropdown";
import { Combobox } from "@/components/ui/combobox";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { TimePicker12 } from "../time-picker-12h";
import { useGeofenceStore } from "@/store/geofenceStore";
import { toast } from "sonner";

interface SearchResult {
  lat: string;
  lon: string;
  display_name: string;
}

interface Coords {
  lat: number;
  lng: number;
}

interface Props {
  locationSearchQuery: string;
  setLocationSearchQuery: (value: string) => void;
  searchResults: SearchResult[];
  showSearchResults: boolean;
  setShowSearchResults?: (value: boolean) => void;
  onSearchFocus?: () => void;
  selectSearchResult: (result: SearchResult) => void;
  currentGeofenceName: string;
  updateGeofenceName: (value: string) => void;
  currentRadius: number | "";
  updateRadius: (value: number | "") => void;
  currentCoords: Coords;
  updateCoordinates: (lat: number, lng: number) => void;
  openStreetView: () => void;
  saveGeofences: () => void;
  isLoading: boolean;
  tempGeofence: any;
  selectedSchool: School | null;
  handleSchoolSelect: (school: School | null) => void;
  selectedBranch: Branch | null;
  handleBranchSelect: (branch: Branch | null) => void;
  targetType?: "route" | "geotag";
  selectedGeoTag?: any | null;
  handleGeoTagSelect?: (geoTag: any | null) => void;
  geoTagList?: any[];
  alarmRules?: "both" | "enter" | "exit";
  setAlarmRules?: (val: "both" | "enter" | "exit") => void;
  boundaryToleranceMeter?: number;
  setBoundaryToleranceMeter?: (val: number) => void;
  cooldownMinutes?: number;
  setCooldownMinutes?: (val: number) => void;
  role: string;
  schools: School[];
  branches: Branch[];
  schoolId?: string;
  branchId?: string;
  selectedRoute?: Route | null;
  handleRouteSelect?: (route: Route | null) => void;
  pickupTime?: Date | undefined;
  setPickupTime?: (time: Date | undefined) => void;
  dropTime?: Date | undefined;
  setDropTime?: (time: Date | undefined) => void;
}

function parseTimeStringToDate(timeString: string): Date | null {
  try {
    const match = timeString.match(/(\d+):(\d+)\s*(am|pm)/i);
    if (!match) return null;

    let hours = parseInt(match[1], 10);
    const minutes = parseInt(match[2], 10);
    const meridiem = match[3].toLowerCase();

    if (meridiem === "pm" && hours < 12) {
      hours += 12;
    } else if (meridiem === "am" && hours === 12) {
      hours = 0;
    }

    const date = new Date();
    date.setHours(hours);
    date.setMinutes(minutes);
    date.setSeconds(0);
    date.setMilliseconds(0);

    return date;
  } catch (error) {
    console.error("Failed to parse time string:", timeString, error);
    return null;
  }
}

const GeofenceConfigurationPanel: React.FC<Props> = ({
  pickupTime,
  setPickupTime,
  dropTime,
  setDropTime,
  handleRouteSelect,
  handleBranchSelect,
  handleSchoolSelect,
  selectedRoute,
  selectedSchool,
  selectedBranch,
  targetType = "route",
  selectedGeoTag,
  handleGeoTagSelect,
  geoTagList = [],
  alarmRules = "both",
  setAlarmRules,
  boundaryToleranceMeter = 5,
  setBoundaryToleranceMeter,
  cooldownMinutes = 2,
  setCooldownMinutes,
  locationSearchQuery,
  setLocationSearchQuery,
  searchResults,
  showSearchResults,
  setShowSearchResults,
  onSearchFocus,
  selectSearchResult,
  currentGeofenceName,
  updateGeofenceName,
  currentRadius,
  updateRadius,
  currentCoords,
  updateCoordinates,
  openStreetView,
  saveGeofences,
  isLoading,
  tempGeofence,
  role,
  schools,
  branches,
  schoolId,
  branchId,
}) => {
  const editRowData = useGeofenceStore((state) => state.rowData);

  const lastInitializedId = useRef<string | null>(null);
  const routeInitialized = useRef<boolean>(false);

  const { data: rawRoutesData } = useRouteDropdown(
    selectedBranch?._id || (role === "branch" ? branchId : undefined),
    !!(selectedBranch?._id || (role === "branch" ? branchId : undefined))
  );

  const routesData: any[] = useMemo(
    () =>
      Array.isArray(rawRoutesData)
        ? rawRoutesData
        : (rawRoutesData as any)?.data || [],
    [rawRoutesData]
  );

  const schoolItems = useMemo(
    () =>
      schools.map((school) => ({
        label: school.schoolName?.trim() || `School ${school._id}`,
        value: school._id,
      })),
    [schools]
  );

  const branchItems = useMemo(
    () =>
      branches.map((branch) => ({
        label: branch.branchName?.trim() || `Branch ${branch._id}`,
        value: branch._id,
      })),
    [branches]
  );

  const geoTagItems = useMemo(
    () =>
      (geoTagList || []).map((device: any) => {
        const devName = device.name || device.sn || "BLE GeoTag";
        const child =
          typeof device.childId === "object"
            ? device.childId?.childName
            : undefined;
        return {
          label: child ? `${devName} (${child})` : devName,
          value: device._id || device.deviceId || device.sn,
        };
      }),
    [geoTagList]
  );

  const routeItems = useMemo(
    () =>
      routesData.map((route) => ({
        label:
          (route.routeNumber || route.name)?.trim() || `Route ${route._id}`,
        value: route._id,
      })),
    [routesData]
  );

  // Main initialization - only depends on editRowData._id (for route geofences)
  useEffect(() => {
    if (
      targetType !== "geotag" &&
      editRowData &&
      editRowData._id &&
      editRowData._id !== lastInitializedId.current
    ) {
      // console.log("=== 🚀 INITIALIZING EDIT MODE ===");
      // console.log("EditRowData:", editRowData);
      // console.log(
      //   "Schools available:",
      //   schools.length,
      //   schools.map((s) => ({ id: s._id, name: s.schoolName }))
      // );
      // console.log(
      //   "Branches available:",
      //   branches.length,
      //   branches.map((b) => ({ id: b._id, name: b.branchName }))
      // );

      lastInitializedId.current = editRowData._id;
      routeInitialized.current = false;

      // Basic fields
      if (editRowData.geofenceName) {
        updateGeofenceName(editRowData.geofenceName);
      }

      if (editRowData.area?.radius) {
        updateRadius(editRowData.area.radius);
      }

      if (editRowData.area?.center && Array.isArray(editRowData.area.center)) {
        const [lat, lng] = editRowData.area.center;
        updateCoordinates(lat, lng);
      }

      // Times
      if (editRowData.pickupTime) {
        const pickupDate = parseTimeStringToDate(editRowData.pickupTime);
        if (pickupDate) setPickupTime?.(pickupDate);
      }

      if (editRowData.dropTime) {
        const dropDate = parseTimeStringToDate(editRowData.dropTime);
        if (dropDate) setDropTime?.(dropDate);
      }

      // School
      if (editRowData.schoolId) {
        // console.log("Looking for school with ID:", editRowData.schoolId);
        const matchingSchool = schools.find(
          (s) => s._id === editRowData.schoolId
        );
        if (matchingSchool) {
          // console.log("✅ Found school:", matchingSchool.schoolName);
          handleSchoolSelect(matchingSchool);
        } else {
          // console.error(
          //   "❌ School NOT found! Available IDs:",
          //   schools.map((s) => s._id)
          // );
          toast.error("❌ School NOT found!");
        }
      }

      // Branch
      if (editRowData.branchId) {
        // console.log("Looking for branch with ID:", editRowData.branchId);
        const matchingBranch = branches.find(
          (b) => b._id === editRowData.branchId
        );
        if (matchingBranch) {
          // console.log("✅ Found branch:", matchingBranch.branchName);
          handleBranchSelect(matchingBranch);
        } else {
          // console.error(
          //   "❌ Branch NOT found! Available IDs:",
          //   branches.map((b) => b._id)
          // );
        }
      }
    }
  }, [editRowData?._id]); // ONLY depend on _id to avoid infinite loop

  // Separate effect for route initialization
  useEffect(() => {
    if (
      editRowData &&
      editRowData._id === lastInitializedId.current &&
      editRowData.routeObjId &&
      routesData.length > 0 &&
      handleRouteSelect &&
      !routeInitialized.current
    ) {
      // console.log("=== 🚌 ROUTE INITIALIZATION ===");
      // console.log("Looking for route with ID:", editRowData.routeObjId);
      // console.log(
      //   "Routes available:",
      //   routesData.length,
      //   routesData.map((r) => ({ id: r._id, name: r.routeNumber || r.name }))
      // );

      const matchingRoute = routesData.find(
        (r) => r._id === editRowData.routeObjId
      );

      if (matchingRoute) {
        // console.log(
        //   "✅ Found route:",
        //   matchingRoute.routeNumber || matchingRoute.name
        // );
        handleRouteSelect(matchingRoute);
        routeInitialized.current = true;
      } else {
        // console.error(
        //   "❌ Route NOT found! Available IDs:",
        //   routesData.map((r) => r._id)
        // );
      }
    }
  }, [routesData.length, editRowData?.routeObjId, editRowData?._id]);

  // Cleanup on unmount or when editRowData clears
  useEffect(() => {
    if (!editRowData) {
      // console.log("=== 🧹 CLEARING EDIT MODE ===");
      lastInitializedId.current = null;
      routeInitialized.current = false;
    }
  }, [editRowData]);

  // Debug current state
  useEffect(() => {
    console.log(dropTime);
    console.log(pickupTime);
  }, [dropTime, pickupTime]);

  return (
    <Card className="absolute top-14 right-4 w-auto min-w-[500px] max-w-[60vw] z-[1000]">
      <CardContent className=" space-y-4">
        <h2 className="text-lg font-semibold">Configuration</h2>

        <div className="flex justify-around items-center">
          {role === "superAdmin" && (
            <div className="space-y-2">
              <Label>
                School <span className="text-red-500">*</span>
              </Label>
              <Combobox
                items={schoolItems}
                value={selectedSchool?._id}
                onValueChange={(value) => {
                  const school = schools.find((s) => s._id === value) || null;
                  handleSchoolSelect(school);
                }}
                placeholder="Select school"
                searchPlaceholder="Search school..."
                emptyMessage="No school found"
                width="w-[140px]"
              />
            </div>
          )}

          {["superAdmin", "branchGroup", "school"].includes(role) && (
            <div className="space-y-2">
              <Label>
                Branch <span className="text-red-500">*</span>
              </Label>
              <Combobox
                items={branchItems}
                value={selectedBranch?._id}
                onValueChange={(value) => {
                  const branch = branches.find((b) => b._id === value) || null;
                  handleBranchSelect(branch);
                }}
                placeholder="Select branch"
                searchPlaceholder="Search branch..."
                emptyMessage="No branch found"
                width="w-[140px]"
                disabled={role === "superAdmin" && !selectedSchool}
              />
            </div>
          )}

          {targetType === "geotag" ? (
            <div className="space-y-2">
              <Label>GeoTag</Label>
              <Combobox
                items={geoTagItems}
                value={
                  selectedGeoTag?._id ||
                  selectedGeoTag?.deviceId ||
                  selectedGeoTag?.sn
                }
                onValueChange={(value) => {
                  const tag =
                    (geoTagList || []).find(
                      (g: any) =>
                        g._id === value ||
                        g.deviceId === value ||
                        g.sn === value
                    ) || null;
                  handleGeoTagSelect?.(tag);
                }}
                placeholder="Select GeoTag"
                searchPlaceholder="Search GeoTag..."
                emptyMessage="No GeoTag found"
                width="w-[140px]"
              />
            </div>
          ) : (
            handleRouteSelect && (
              <div className="space-y-2">
                <Label>
                  Route <span className="text-red-500">*</span>
                </Label>
                <Combobox
                  items={routeItems}
                  value={selectedRoute?._id}
                  onValueChange={(value) => {
                    const route = routesData.find((r) => r._id === value) || null;
                    handleRouteSelect(route);
                  }}
                  placeholder="Select route"
                  searchPlaceholder="Search school..."
                  emptyMessage="No route found"
                  width="w-[140px]"
                  disabled={!(selectedBranch || (role === "branch" ? branchId : undefined))}
                />
              </div>
            )
          )}
        </div>

        {/* Rest of your JSX - no changes */}
        <div className="space-y-2 relative">
          <Label>Search Location</Label>
          <Input
            type="text"
            placeholder="Search for a location..."
            value={locationSearchQuery}
            onChange={(e) => setLocationSearchQuery(e.target.value)}
            onFocus={() => onSearchFocus?.()}
            onClick={() => onSearchFocus?.()}
            onBlur={() => {
              setTimeout(() => setShowSearchResults?.(false), 200);
            }}
            className="text-sm mt-1"
          />
          {showSearchResults && searchResults.length > 0 && (
            <div className="absolute z-50 w-full mt-1 bg-white border border-gray-200 rounded-md shadow-lg max-h-60 overflow-y-auto">
              {searchResults.map((result, index) => (
                <div
                  key={index}
                  onClick={() => selectSearchResult(result)}
                  className="px-3 py-2 hover:bg-gray-100 cursor-pointer text-sm"
                >
                  {result.display_name}
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="space-y-2">
          <Label>
            Geofence Name <span className="text-red-500">*</span>
          </Label>
          <Input
            type="text"
            placeholder="Enter geofence name"
            value={currentGeofenceName}
            onChange={(e) => updateGeofenceName(e.target.value)}
            className="text-sm mt-1"
          />
        </div>

        <div className="space-y-2">
          <Label>
            Radius (meters) <span className="text-red-500">*</span>
          </Label>
          <Input
            type="number"
            placeholder="Enter radius in meters"
            value={currentRadius}
            onChange={(e) => {
              const val = e.target.value;
              updateRadius(val === "" ? "" : Number(val));
            }}
            className="text-sm mt-1"
          />
        </div>

        {targetType === "geotag" ? (
          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-2">
              <Label>Alarm Rules</Label>
              <Select
                value={alarmRules || "both"}
                onValueChange={(val: "both" | "enter" | "exit") =>
                  setAlarmRules?.(val)
                }
              >
                <SelectTrigger className="w-full h-9 text-sm">
                  <SelectValue placeholder="Select alarm rule" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="both">Both (Enter & Exit Alerts)</SelectItem>
                  <SelectItem value="enter">Entry Alerts Only</SelectItem>
                  <SelectItem value="exit">Exit Alerts Only</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label>Tolerance & Cooldown</Label>
              <div className="flex items-center gap-2">
                <div className="flex-1">
                  <Input
                    type="number"
                    min="0"
                    max="500"
                    value={boundaryToleranceMeter ?? 5}
                    onChange={(e) =>
                      setBoundaryToleranceMeter?.(Number(e.target.value) || 0)
                    }
                    placeholder="5m"
                    className="h-9 text-xs"
                    title="Boundary Tolerance (meters)"
                  />
                </div>
                <div className="flex-1">
                  <Input
                    type="number"
                    min="0"
                    max="120"
                    value={cooldownMinutes ?? 2}
                    onChange={(e) =>
                      setCooldownMinutes?.(Number(e.target.value) || 0)
                    }
                    placeholder="2min"
                    className="h-9 text-xs"
                    title="Cooldown (minutes)"
                  />
                </div>
              </div>
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-2">
              <Label>
                Pickup time <span className="text-red-500">*</span>
              </Label>
              <TimePicker12
                date={pickupTime}
                setDate={setPickupTime || (() => {})}
              />
            </div>
            <div className="space-y-2">
              <Label>Drop time</Label>
              <TimePicker12
                date={dropTime}
                setDate={setDropTime || (() => {})}
              />
            </div>
          </div>
        )}

        <div className="grid grid-cols-2 gap-4">
          <div className="space-y-1">
            <Label className="text-xs">
              Latitude <span className="text-red-500">*</span>
            </Label>
            <Input
              type="number"
              step="0.000001"
              value={currentCoords.lat}
              placeholder={String(currentCoords.lat)}
              onChange={(e) =>
                updateCoordinates(parseFloat(e.target.value), currentCoords.lng)
              }
              className="text-xs"
            />
          </div>
          <div className="space-y-1">
            <Label className="text-xs">
              Longitude <span className="text-red-500">*</span>
            </Label>
            <Input
              type="number"
              step="0.000001"
              value={currentCoords.lng}
              placeholder={String(currentCoords.lng)}
              onChange={(e) =>
                updateCoordinates(currentCoords.lat, parseFloat(e.target.value))
              }
              className="text-xs"
            />
          </div>
        </div>

        <div className="space-y-2 pt-4">
          <Button
            variant="outline"
            className="w-full cursor-pointer"
            onClick={openStreetView}
            type="button"
          >
            <ExternalLink className="w-4 h-4 mr-2" />
            Street View
          </Button>
          <Button
            className="w-full cursor-pointer"
            onClick={saveGeofences}
            disabled={isLoading || !tempGeofence}
            type="button"
          >
            <Save className="w-4 h-4 mr-2" />
            {isLoading ? "Saving..." : "Save Geofence"}
          </Button>
        </div>
      </CardContent>
    </Card>
  );
};

export default GeofenceConfigurationPanel;
