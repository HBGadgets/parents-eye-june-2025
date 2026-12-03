import React, {
  useEffect,
  useRef,
  useState,
  useMemo,
  useCallback,
  useImperativeHandle,
  forwardRef,
} from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { DeviceHistoryItem } from "@/data/sampleData";
import { reverseGeocode } from "@/util/reverse-geocode";
import { MarkerPlayer } from "@/lib/leaflet-marker-player";
import type { Point } from "@/types/marker-player.types";
import { PlaybackControls } from "./playback-controls";
import { LiaTrafficLightSolid } from "react-icons/lia";
import {
  Satellite,
  Maximize2,
  Minimize2,
  LocateFixed,
  Gauge,
  Route,
} from "lucide-react";
import { getValidDeviceCategory } from "@/components/statusIconMap";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";

// Fix for default markers
delete (L.Icon.Default.prototype as any)._getIconUrl;
L.Icon.Default.mergeOptions({
  iconRetinaUrl:
    "https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.7.1/images/marker-icon-2x.png",
  iconUrl:
    "https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.7.1/images/marker-icon.png",
  shadowUrl:
    "https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.7.1/images/marker-shadow.png",
});

interface VehicleMapProps {
  data: DeviceHistoryItem[];
  currentIndex?: number;
  isExpanded?: boolean;
  onProgressChange?: (progress: number) => void;
  activeStopId?: number | null;
  stops?: any[];
  onStopClick?: (stop: any) => void;
  stopAddressMap?: Record<number, string>;
  deviceCategory?: string;
  showArrows?: boolean;
  onToggleArrows?: () => void;
  onFullscreenChange?: (isFullscreen: boolean) => void;
}

type RoutePoint = {
  coordinates: [number, number];
  course: number;
};

export interface VehicleMapHandle {
  /** Imperatively seek the map marker to a progress value (0-100) */
  seekToProgress: (progress: number) => void;
}

const VehicleMapInner = forwardRef<VehicleMapHandle, VehicleMapProps>(
  (
    {
      data,
      isExpanded,
      onProgressChange,
      activeStopId,
      stops,
      onStopClick,
      stopAddressMap = {},
      deviceCategory = "CAR",
      showArrows: showArrowsProp,
      onToggleArrows,
      onFullscreenChange,
    },
    ref,
  ) => {
    // Minimum non-zero segment duration in ms (allows fast skipping across dense/duplicate GPS points)
    const MIN_SEGMENT_MS = 1;

    const DEFAULT_CENTER: [number, number] = [30.73448, 79.067696];
    const wrapperRef = useRef<HTMLDivElement>(null);
    const mapContainerRef = useRef<HTMLDivElement>(null);
    const mapRef = useRef<L.Map | null>(null);
    const markerPlayerRef = useRef<MarkerPlayer | null>(null);
    const tileLayerRef = useRef<L.TileLayer | null>(null);
    const polylineRef = useRef<L.Polyline | null>(null);
    const arrowLayerRef = useRef<L.LayerGroup | null>(null);
    const allArrowMarkersRef = useRef<L.Marker[]>([]);
    const startFlagRef = useRef<L.Marker | null>(null);
    const endFlagRef = useRef<L.Marker | null>(null);
    const stopMarkersRef = useRef<Map<number, L.Marker>>(new Map());
    const createAllArrowMarkersRef = useRef<() => void>(() => {});
    const invalidateTimersRef = useRef<ReturnType<typeof setTimeout>[]>([]);

    const [isRouteDrawn, setIsRouteDrawn] = useState(false);
    const [startAddress, setStartAddress] = useState<string>("");
    const [endAddress, setEndAddress] = useState<string>("");
    const [isPlaying, setIsPlaying] = useState(false);
    const [playbackSpeed, setPlaybackSpeed] = useState(1);
    const [progress, setProgress] = useState(0);
    const [isSatelliteView, setIsSatelliteView] = useState(false);
    const [showTraffic, setShowTraffic] = useState(false);
    const [isFullscreen, setIsFullscreen] = useState(false);
    const [isAutoFollow, setIsAutoFollow] = useState(true);
    const [showSpeedBadge, setShowSpeedBadge] = useState(true);
    const [internalShowArrows, setInternalShowArrows] = useState(true);

    const isAutoFollowRef = useRef(true);
    const isUserInteractingRef = useRef(false);
    const flyToUntilRef = useRef(0);
    const lastAutoPanRef = useRef(0);
    const showSpeedBadgeRef = useRef(true);
    const lastSpeedLabelRef = useRef("0.0 km/h");
    const currentAngleRef = useRef(0);

    const effectiveShowArrows =
      showArrowsProp !== undefined ? showArrowsProp : internalShowArrows;

    const handleToggleArrows = useCallback(() => {
      if (onToggleArrows) {
        onToggleArrows();
      } else {
        setInternalShowArrows((prev) => !prev);
      }
    }, [onToggleArrows]);

    // Memoize completeRoute to prevent recalculation on every render
    const completeRoute: RoutePoint[] = useMemo(() => {
      return data.map((item) => ({
        coordinates: [item.latitude, item.longitude] as [number, number],
        course: item.course,
      }));
    }, [data]);

    const formatVehicleBadgeHtml = useCallback((point?: DeviceHistoryItem) => {
      const speedText = `${
        Number.isFinite(point?.speed) ? Number(point?.speed).toFixed(1) : "0.0"
      } km/h`;
      let timeText = "--:--:--";
      const bleTime = (
        point as (DeviceHistoryItem & { locationTimeIST?: string }) | undefined
      )?.locationTimeIST;
      if (bleTime) {
        timeText = bleTime;
      } else if (point?.createdAt) {
        const d = new Date(point.createdAt);
        if (!isNaN(d.getTime())) {
          timeText = d.toLocaleString("en-GB", {
            day: "2-digit",
            month: "2-digit",
            year: "numeric",
            hour: "2-digit",
            minute: "2-digit",
            second: "2-digit",
            hour12: true,
            timeZone: "UTC",
          });
        }
      }
      return `<div style="display:flex;flex-direction:column;align-items:center;line-height:1.2;gap:1px;"><span style="font-weight:700;font-size:11px;">${speedText}</span><span style="font-size:10px;opacity:0.85;">${timeText}</span></div>`;
    }, []);

    // Vehicle / GeoTag BLE icon
    const createVehicleIcon = useCallback(() => {
      if (deviceCategory?.toUpperCase() === "BLE") {
        const size = 42;
        return L.divIcon({
          className: "ble-history-marker",
          html: `
          <div class="vehicle-rotator" style="
            width: ${size}px;
            height: ${size}px;
            display: flex;
            align-items: center;
            justify-content: center;
          ">
            <img
              src="/geotag-icon/crtag.png"
              alt="GeoTag"
              style="
                width: ${size}px;
                height: ${size}px;
                object-fit: contain;
                filter: drop-shadow(0 4px 8px rgba(0,0,0,0.4));
              "
            />
          </div>
        `,
          iconSize: [size, size],
          iconAnchor: [size / 2, size / 2],
        });
      }

      const size = 100;
      const category = getValidDeviceCategory(deviceCategory);
      return L.divIcon({
        className: "",
        html: `
        <div class="vehicle-rotator" style="
          width: ${size}px;
          height: ${size}px;
          display: flex;
          align-items: center;
          justify-content: center;
          transform-origin: center center;
          overflow: hidden;
        ">
          <img src="/${category}/top-view/green.svg" style="width:${size}px; height:${size}px; max-width:${size}px; max-height:${size}px; object-fit:contain; display:block; filter:drop-shadow(0 2px 4px rgba(0,0,0,0.3));" />
        </div>
      `,
        iconSize: [size, size],
        iconAnchor: [size / 2, size / 2],
      });
    }, [deviceCategory]);

    const createFlagIcon = useCallback(
      (color: "green" | "red", size: number = 24) => {
        const flagColor = color === "green" ? "#10b981" : "#ef4444";
        return L.divIcon({
          className: `${color}-flag`,
          html: `
          <div style="width: ${size}px; height: ${size}px; display: flex; align-items: center; justify-content: center;">
            <svg viewBox="0 0 24 24" style="width: ${size}px; height: ${size}px; fill: ${flagColor}; filter: drop-shadow(2px 2px 4px rgba(0,0,0,0.3));">
              <path d="M14.4 6L14 4H5v17h2v-7h5.6l.4 2h7V6z"/>
            </svg>
          </div>
        `,
          iconSize: [size, size],
          iconAnchor: [size / 2, size - 2],
        });
      },
      [],
    );

    const createArrowIcon = useCallback((course: number, size: number = 34) => {
      return L.divIcon({
        className: "course-arrow",
        html: `
          <div style="transform: rotate(${
            course + 180
          }deg); width: ${size}px; height: ${size}px; display: flex; align-items: center; justify-content: center;">
            <div style="display: flex; flex-direction: column; align-items: center; margin-top: -3px;">
              <svg width="${Math.round(size * 0.75)}" height="${Math.round(
                size * 0.75,
              )}" viewBox="0 0 24 24" fill="none" style="filter: drop-shadow(2px 2px 4px rgba(0,0,0,0.7));">
                <path d="M7 6L12 11L17 6" stroke="white" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/>
                <path d="M7 14L12 19L17 14" stroke="white" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/>
              </svg>
            </div>
          </div>
        `,
        iconSize: [size, size],
        iconAnchor: [size / 2, size / 2],
      });
    }, []);

    const getBearing = useCallback((from: L.LatLng, to: L.LatLng): number => {
      const lat1 = (from.lat * Math.PI) / 180;
      const lat2 = (to.lat * Math.PI) / 180;
      const dLng = ((to.lng - from.lng) * Math.PI) / 180;

      const y = Math.sin(dLng) * Math.cos(lat2);
      const x =
        Math.cos(lat1) * Math.sin(lat2) -
        Math.sin(lat1) * Math.cos(lat2) * Math.cos(dLng);

      const brng = (Math.atan2(y, x) * 180) / Math.PI;
      return (brng + 360) % 360;
    }, []);

    // Returns arrow spacing in metres for a given zoom level
    const getArrowSpacingForZoom = useCallback((zoom: number): number => {
      const baseZoom = 15;
      const baseSpacing = 1000;
      return Math.max(1000, baseSpacing * Math.pow(2, baseZoom - zoom));
    }, []);

    const createAllArrowMarkers = useCallback(() => {
      if (!mapRef.current || !data || data.length === 0) return;
      const map = mapRef.current;
      const zoom = map.getZoom() ?? 15;
      const arrowSpacing = getArrowSpacingForZoom(zoom);

      allArrowMarkersRef.current.forEach((marker) => {
        if (marker && marker.remove) marker.remove();
      });
      allArrowMarkersRef.current = [];

      if (arrowLayerRef.current) {
        arrowLayerRef.current.clearLayers();
      }

      if (!effectiveShowArrows || !arrowLayerRef.current) return;

      // Viewport culling: only instantiate DOM markers for arrows inside the padded viewport
      const paddedBounds = map.getBounds().pad(0.4);
      const south = paddedBounds.getSouth();
      const north = paddedBounds.getNorth();
      const west = paddedBounds.getWest();
      const east = paddedBounds.getEast();
      const isInView = (lat: number, lng: number) =>
        lat >= south && lat <= north && lng >= west && lng <= east;
      const MAX_VISIBLE_ARROWS = 120;

      const arrowSize = Math.max(16, Math.min(28, zoom + 10));

      // Place an arrow at the start if in view
      if (data.length > 0 && isInView(data[0].latitude, data[0].longitude)) {
        const startPt = data[0];
        const marker = L.marker([startPt.latitude, startPt.longitude], {
          icon: createArrowIcon(startPt.course, arrowSize),
          interactive: true,
          zIndexOffset: -1000,
        });

        marker.addTo(arrowLayerRef.current);
        marker.bindTooltip(
          `Speed: ${startPt.speed?.toFixed(1) || "N/A"} km/h`,
          {
            permanent: false,
            direction: "top",
            offset: [0, -10],
          },
        );

        allArrowMarkersRef.current.push(marker);
      }

      let distanceSinceLastArrow = 0;
      let lastPoint = data[0];

      for (let i = 1; i < data.length; i++) {
        if (allArrowMarkersRef.current.length >= MAX_VISIBLE_ARROWS) break;

        const point = data[i];
        const dist = L.latLng(
          lastPoint.latitude,
          lastPoint.longitude,
        ).distanceTo(L.latLng(point.latitude, point.longitude));

        if (dist === 0) {
          lastPoint = point;
          continue;
        }

        let segmentCovered = 0;

        while (
          distanceSinceLastArrow + (dist - segmentCovered) >=
          arrowSpacing
        ) {
          const distanceToNextArrow = arrowSpacing - distanceSinceLastArrow;
          segmentCovered += distanceToNextArrow;

          const fraction = segmentCovered / dist;
          const lat =
            lastPoint.latitude +
            (point.latitude - lastPoint.latitude) * fraction;
          const lng =
            lastPoint.longitude +
            (point.longitude - lastPoint.longitude) * fraction;

          distanceSinceLastArrow = 0;

          if (!isInView(lat, lng)) {
            continue;
          }

          if (allArrowMarkersRef.current.length >= MAX_VISIBLE_ARROWS) {
            break;
          }

          const bearing = getBearing(
            L.latLng(lastPoint.latitude, lastPoint.longitude),
            L.latLng(point.latitude, point.longitude),
          );

          const arrowIcon = createArrowIcon(bearing, arrowSize);
          const marker = L.marker([lat, lng], {
            icon: arrowIcon,
            interactive: true,
            zIndexOffset: -1000,
          });

          marker.addTo(arrowLayerRef.current);

          marker.bindTooltip(
            `Speed: ~${point.speed?.toFixed(1) || "N/A"} km/h`,
            {
              permanent: false,
              direction: "top",
              offset: [0, -10],
            },
          );

          marker.on("click", () => {
            const formattedTime = new Date(point.createdAt).toLocaleTimeString(
              "en-GB",
              {
                year: "numeric",
                month: "2-digit",
                day: "2-digit",
                hour: "2-digit",
                minute: "2-digit",
                second: "2-digit",
                hour12: true,
                timeZone: "UTC",
              },
            );

            marker
              .bindPopup(
                `
<div style="
  font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
  padding: 8px 4px;
  min-width: 200px;
  line-height: 1.5;
  color: #374151;
">
  <div style="
    font-size: 14px;
    font-weight: 600;
    color: #111827;
    margin-bottom: 10px;
    padding-bottom: 8px;
    border-bottom: 1px solid #e5e7eb;
  ">
    Vehicle Info
  </div>
  <div style="font-size: 12px; margin-bottom: 4px;">
    <div style="display: grid; grid-template-columns: 60px 1fr; gap: 6px 8px;">
      <span style="color: #6b7280; font-weight: 500;">Speed:</span>
      <span style="color: #111827; font-weight: 600;">~${
        point.speed?.toFixed(1) || "N/A"
      } km/h</span>
      <span style="color: #6b7280; font-weight: 500;">Time:</span>
      <span style="color: #111827;">${formattedTime}</span>
    </div>
  </div>
</div>
`,
              )
              .openPopup();
          });

          allArrowMarkersRef.current.push(marker);
        }

        distanceSinceLastArrow += dist - segmentCovered;
        lastPoint = point;
      }
    }, [
      data,
      createArrowIcon,
      effectiveShowArrows,
      getArrowSpacingForZoom,
      getBearing,
    ]);

    const createStopIcon = (isActive: boolean) =>
      L.divIcon({
        className: "stop-marker",
        html: `
        <div style="
          width: 18px;
          height: 18px;
          background: ${isActive ? "#ef4444" : "#f97316"};
          border-radius: 50%;
          border: 3px solid white;
          box-shadow: 0 0 8px rgba(0,0,0,0.4);
        "></div>
      `,
        iconSize: [18, 18],
        iconAnchor: [9, 9],
      });

    // Smooth bearing rotation with <0.75deg jitter filter
    const smoothRotateVehicle = useCallback(
      (marker: L.Marker, targetAngle: number) => {
        const el = marker.getElement();
        if (!el) return;

        const rotator = el.querySelector(
          ".vehicle-rotator",
        ) as HTMLElement | null;
        if (!rotator) return;

        let diff = targetAngle - currentAngleRef.current;
        while (diff > 180) diff -= 360;
        while (diff < -180) diff += 360;

        if (Math.abs(diff) < 0.75) return;

        currentAngleRef.current =
          (currentAngleRef.current + diff * 0.35 + 360) % 360;

        rotator.style.transform = `rotate(${currentAngleRef.current}deg) translateZ(0)`;
      },
      [],
    );

    // Initialize map once
    useEffect(() => {
      if (!mapContainerRef.current || mapRef.current) return;

      const hasData = data && data.length > 0;
      const initialCenter: [number, number] = hasData
        ? [data[0].latitude, data[0].longitude]
        : DEFAULT_CENTER;

      const map = L.map(mapContainerRef.current, {
        center: initialCenter,
        zoom: hasData ? 15 : 17,
        maxZoom: 20,
        preferCanvas: true,
        zoomControl: false,
        fadeAnimation: true,
        zoomAnimation: true,
        zoomSnap: 0,
        zoomDelta: 1,
        scrollWheelZoom: false,
      });

      tileLayerRef.current = L.tileLayer(
        "https://{s}.google.com/vt/lyrs=m&x={x}&y={y}&z={z}&scale=2",
        {
          subdomains: ["mt0", "mt1", "mt2", "mt3"],
          maxZoom: 20,
          maxNativeZoom: 20,
          updateWhenZooming: false,
          updateWhenIdle: true,
          keepBuffer: 2,
          crossOrigin: true,
        },
      ).addTo(map);

      mapRef.current = map;
      arrowLayerRef.current = L.layerGroup().addTo(map);

      let dragResumeTimer: ReturnType<typeof setTimeout> | null = null;

      // Custom smooth wheel / trackpad / pinch-to-zoom handler.
      // Leaflet's built-in ScrollWheelZoom drops events during its 250ms
      // _animatingZoom lock and quantizes tiny trackpad deltas via zoomSnap.
      const containerEl = mapContainerRef.current;
      let wheelRafId: number | null = null;
      let wheelSettleTimer: ReturnType<typeof setTimeout> | null = null;
      let isWheelZooming = false;
      let currentWheelZoom = map.getZoom();
      let targetWheelZoom = currentWheelZoom;
      let wheelCursorPoint = L.point(0, 0);
      let wheelAnchorLatLng = map.getCenter();

      const cancelWheelZoom = () => {
        if (wheelRafId !== null) {
          cancelAnimationFrame(wheelRafId);
          wheelRafId = null;
        }
        if (wheelSettleTimer !== null) {
          clearTimeout(wheelSettleTimer);
          wheelSettleTimer = null;
        }
        isWheelZooming = false;
      };

      const finishWheelZoom = () => {
        wheelSettleTimer = null;
        if (!isWheelZooming || !mapRef.current) return;
        isWheelZooming = false;
        const finalZoom = (map as any)._limitZoom(currentWheelZoom);
        const finalCenter = map.getCenter();
        if (map.options.zoomAnimation) {
          // _animateZoom with noUpdate=false keeps existing tiles visible
          // (noPrune=true) while loading new-level tiles, avoiding gray flashes.
          (map as any)._animateZoom(finalCenter, finalZoom, true, false);
        } else {
          (map as any)._resetView(finalCenter, finalZoom);
        }
      };

      const stepWheelZoom = () => {
        wheelRafId = null;
        if (!isWheelZooming || !mapRef.current) return;

        const diff = targetWheelZoom - currentWheelZoom;
        const prevZoom = currentWheelZoom;
        if (Math.abs(diff) < 0.005) {
          currentWheelZoom = targetWheelZoom;
        } else {
          currentWheelZoom += diff * 0.32;
        }

        if (currentWheelZoom !== prevZoom) {
          const viewHalf = map.getSize().divideBy(2);
          const cursorOffset = wheelCursorPoint.subtract(viewHalf);
          const newCenter = map.unproject(
            map
              .project(wheelAnchorLatLng, currentWheelZoom)
              .subtract(cursorOffset),
            currentWheelZoom,
          );

          (map as any)._move(newCenter, currentWheelZoom, {
            pinch: true,
            round: false,
          });
        }

        if (currentWheelZoom !== targetWheelZoom) {
          wheelRafId = requestAnimationFrame(stepWheelZoom);
        } else {
          if (wheelSettleTimer !== null) {
            clearTimeout(wheelSettleTimer);
          }
          wheelSettleTimer = setTimeout(finishWheelZoom, 120);
        }
      };

      const handleWheel = (e: WheelEvent) => {
        e.preventDefault();
        e.stopPropagation();

        if (!e.deltaY) return;

        let pixelDelta = -e.deltaY;
        if (e.deltaMode === 1) {
          pixelDelta *= 20;
        } else if (e.deltaMode === 2) {
          pixelDelta *= 60;
        }

        const zoomDelta = e.ctrlKey
          ? Math.max(-0.5, Math.min(0.5, pixelDelta * 0.012))
          : Math.max(-0.8, Math.min(0.8, pixelDelta / 150));

        const minZoom = map.getMinZoom();
        const maxZoom = map.getMaxZoom();
        const baseZoom = isWheelZooming ? targetWheelZoom : map.getZoom();
        const nextTargetZoom = Math.min(
          maxZoom,
          Math.max(minZoom, baseZoom + zoomDelta),
        );

        if (nextTargetZoom === baseZoom && !isWheelZooming) return;

        const nextCursorPoint = map.mouseEventToContainerPoint(e);
        if (!isWheelZooming) {
          if ((map as any)._animatingZoom) {
            (map as any)._onZoomTransitionEnd();
          }
          map.stop();
          (map as any)._moveStart(true, false);
          isWheelZooming = true;
          currentWheelZoom = map.getZoom();
          wheelCursorPoint = nextCursorPoint;
          wheelAnchorLatLng = map.containerPointToLatLng(wheelCursorPoint);
        } else if (
          Math.abs(nextCursorPoint.x - wheelCursorPoint.x) >= 2 ||
          Math.abs(nextCursorPoint.y - wheelCursorPoint.y) >= 2
        ) {
          wheelCursorPoint = nextCursorPoint;
          wheelAnchorLatLng = map.containerPointToLatLng(wheelCursorPoint);
        }

        targetWheelZoom = nextTargetZoom;

        if (wheelSettleTimer !== null) {
          clearTimeout(wheelSettleTimer);
          wheelSettleTimer = null;
        }

        if (wheelRafId === null) {
          wheelRafId = requestAnimationFrame(stepWheelZoom);
        }
      };

      containerEl.addEventListener("wheel", handleWheel, { passive: false });

      const handleDragStart = () => {
        cancelWheelZoom();
        if (dragResumeTimer) {
          clearTimeout(dragResumeTimer);
          dragResumeTimer = null;
        }
        isUserInteractingRef.current = true;
        isAutoFollowRef.current = false;
        setIsAutoFollow(false);
      };

      const handleDragEnd = () => {
        isUserInteractingRef.current = false;
        dragResumeTimer = setTimeout(() => {
          isAutoFollowRef.current = true;
          setIsAutoFollow(true);
        }, 2500);
      };

      const handleZoomStart = () => {
        isUserInteractingRef.current = true;
      };

      const handleZoomEnd = () => {
        isUserInteractingRef.current = false;
      };

      map.on("dragstart", handleDragStart);
      map.on("dragend", handleDragEnd);
      map.on("zoomstart", handleZoomStart);
      map.on("zoomend", handleZoomEnd);

      return () => {
        cancelWheelZoom();
        containerEl.removeEventListener("wheel", handleWheel);
        if (dragResumeTimer) {
          clearTimeout(dragResumeTimer);
        }
        invalidateTimersRef.current.forEach(clearTimeout);
        invalidateTimersRef.current = [];
        try {
          map.stop();
        } catch {}
        map.off("dragstart", handleDragStart);
        map.off("dragend", handleDragEnd);
        map.off("zoomstart", handleZoomStart);
        map.off("zoomend", handleZoomEnd);
        try {
          map.off();
        } catch {}
        allArrowMarkersRef.current.forEach((marker) => marker.remove());
        allArrowMarkersRef.current = [];
        stopMarkersRef.current.forEach((m) => m.remove());
        stopMarkersRef.current.clear();
        if (startFlagRef.current) startFlagRef.current.remove();
        if (endFlagRef.current) endFlagRef.current.remove();
        if (markerPlayerRef.current) markerPlayerRef.current.remove();
        try {
          map.remove();
        } catch {}
        mapRef.current = null;
      };
    }, []);

    // Handle tile layer changes without recreating TileLayer
    useEffect(() => {
      if (!mapRef.current || !tileLayerRef.current) return;

      let lyrsParam = isSatelliteView ? "s" : "m";
      if (showTraffic) {
        lyrsParam += ",traffic";
      }

      tileLayerRef.current.setUrl(
        `https://{s}.google.com/vt/lyrs=${lyrsParam}&x={x}&y={y}&z={z}&scale=2`,
      );
    }, [isSatelliteView, showTraffic]);

    // Draw route with flags
    useEffect(() => {
      if (!mapRef.current) return;
      const map = mapRef.current;

      if (!data || data.length === 0) {
        if (polylineRef.current) polylineRef.current.remove();
        if (startFlagRef.current) startFlagRef.current.remove();
        if (endFlagRef.current) endFlagRef.current.remove();
        if (markerPlayerRef.current) markerPlayerRef.current.remove();
        allArrowMarkersRef.current.forEach((m) => m.remove());
        allArrowMarkersRef.current = [];
        if (arrowLayerRef.current) arrowLayerRef.current.clearLayers();
        setIsRouteDrawn(false);
        return;
      }

      map.invalidateSize();

      if (completeRoute.length > 1) {
        if (polylineRef.current) polylineRef.current.remove();

        const routeCoordinates = completeRoute.map(
          (point) => point.coordinates,
        );

        polylineRef.current = L.polyline(routeCoordinates, {
          color: "#0ea5e9",
          weight: 4,
          opacity: 0.8,
          smoothFactor: 0,
        }).addTo(map);

        try {
          const bounds = polylineRef.current.getBounds();
          if (bounds.isValid()) {
            map.fitBounds(bounds, {
              padding: [50, 50],
              maxZoom: 17,
              animate: false,
            });
          }
        } catch (e) {
          console.warn("Could not fit route bounds:", e);
        }

        const startPoint = data[0];
        const startLat = startPoint.latitude;
        const startLng = startPoint.longitude;
        const startFlagIcon = createFlagIcon("green", 40);

        if (startFlagRef.current) startFlagRef.current.remove();

        const startDate = new Date(startPoint.createdAt).toLocaleTimeString(
          "en-GB",
          {
            year: "numeric",
            month: "2-digit",
            day: "2-digit",
            hour: "2-digit",
            minute: "2-digit",
            second: "2-digit",
            hour12: true,
            timeZone: "UTC",
          },
        );

        startFlagRef.current = L.marker([startLat, startLng], {
          icon: startFlagIcon,
          zIndexOffset: 500,
        }).addTo(map).bindPopup(`
<div style="
  font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
  padding: 8px 4px;
  min-width: 220px;
  line-height: 1.5;
  color: #374151;
">
  <div style="
    font-size: 14px;
    font-weight: 600;
    color: #111827;
    margin-bottom: 10px;
    padding-bottom: 8px;
    border-bottom: 1px solid #e5e7eb;
  ">
    Start Point
  </div>
  <div style="font-size: 12px; margin-bottom: 10px;">
    <div style="color: #6b7280; font-weight: 500; margin-bottom: 4px;">Coordinates</div>
    <div style="
      color: #111827;
      font-family: 'Courier New', monospace;
      background: #f3f4f6;
      padding: 6px 8px;
      border-radius: 4px;
      font-size: 11px;
    ">
      ${startLat.toFixed(6)}, ${startLng.toFixed(6)}
    </div>
  </div>
  <div style="
    padding-top: 8px;
    border-top: 1px solid #e5e7eb;
    font-size: 12px;
    margin-bottom: 10px;
  ">
    <div style="color: #6b7280; font-weight: 500; margin-bottom: 4px;">Address</div>
    <div style="color: #111827; line-height: 1.4;">${
      startAddress || "Loading address..."
    }</div>
  </div>
  <div style="
    padding-top: 8px;
    border-top: 1px solid #e5e7eb;
    font-size: 12px;
  ">
    <div style="color: #6b7280; font-weight: 500; margin-bottom: 4px;">Time</div>
    <div style="color: #111827;">${startDate}</div>
  </div>
</div>
`);

        const endPoint = data[data.length - 1];
        const endLat = endPoint.latitude;
        const endLng = endPoint.longitude;
        const endFlagIcon = createFlagIcon("red", 40);

        if (endFlagRef.current) endFlagRef.current.remove();

        const endDate = new Date(endPoint.createdAt).toLocaleTimeString(
          "en-GB",
          {
            year: "numeric",
            month: "2-digit",
            day: "2-digit",
            hour: "2-digit",
            minute: "2-digit",
            second: "2-digit",
            hour12: true,
            timeZone: "UTC",
          },
        );

        endFlagRef.current = L.marker([endLat, endLng], {
          icon: endFlagIcon,
          zIndexOffset: 500,
        }).addTo(map).bindPopup(`
<div style="
  font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
  padding: 8px 4px;
  min-width: 220px;
  line-height: 1.5;
  color: #374151;
">
  <div style="
    font-size: 14px;
    font-weight: 600;
    color: #111827;
    margin-bottom: 10px;
    padding-bottom: 8px;
    border-bottom: 1px solid #e5e7eb;
  ">
    End Point
  </div>
  <div style="font-size: 12px; margin-bottom: 10px;">
    <div style="color: #6b7280; font-weight: 500; margin-bottom: 4px;">Coordinates</div>
    <div style="
      color: #111827;
      font-family: 'Courier New', monospace;
      background: #f3f4f6;
      padding: 6px 8px;
      border-radius: 4px;
      font-size: 11px;
    ">
      ${endLat.toFixed(6)}, ${endLng.toFixed(6)}
    </div>
  </div>
  <div style="
    padding-top: 8px;
    border-top: 1px solid #e5e7eb;
    font-size: 12px;
    margin-bottom: 10px;
  ">
    <div style="color: #6b7280; font-weight: 500; margin-bottom: 4px;">Address</div>
    <div style="color: #111827; line-height: 1.4;">${
      endAddress || "Loading address..."
    }</div>
  </div>
  <div style="
    padding-top: 8px;
    border-top: 1px solid #e5e7eb;
    font-size: 12px;
  ">
    <div style="color: #6b7280; font-weight: 500; margin-bottom: 4px;">Time</div>
    <div style="color: #111827;">${endDate}</div>
  </div>
</div>
`);

        reverseGeocode(startLat, startLng).then(setStartAddress);
        reverseGeocode(endLat, endLng).then(setEndAddress);

        setIsRouteDrawn(true);
      } else if (data.length === 1) {
        if (polylineRef.current) polylineRef.current.remove();
        if (startFlagRef.current) startFlagRef.current.remove();
        if (endFlagRef.current) endFlagRef.current.remove();
        if (markerPlayerRef.current) markerPlayerRef.current.remove();

        const pt = data[0];
        map.setView([pt.latitude, pt.longitude], 16);
        startFlagRef.current = L.marker([pt.latitude, pt.longitude], {
          icon: createVehicleIcon(),
          zIndexOffset: 500,
        }).addTo(map);
        setIsRouteDrawn(true);
      }
    }, [
      data,
      completeRoute,
      startAddress,
      endAddress,
      createFlagIcon,
      createVehicleIcon,
    ]);

    // Keep ref in sync with the latest callback
    useEffect(() => {
      createAllArrowMarkersRef.current = createAllArrowMarkers;
    });

    // Attach zoomend & throttled moveend listeners to redraw visible arrows for the current viewport
    useEffect(() => {
      if (!mapRef.current) return;
      const map = mapRef.current;
      let lastMoveRedraw = 0;
      let moveTimer: ReturnType<typeof setTimeout> | null = null;

      const onZoomEnd = () => {
        if (moveTimer) {
          clearTimeout(moveTimer);
          moveTimer = null;
        }
        lastMoveRedraw = performance.now();
        createAllArrowMarkersRef.current();
      };

      const onMoveEnd = () => {
        const now = performance.now();
        if (now - lastMoveRedraw >= 250) {
          lastMoveRedraw = now;
          createAllArrowMarkersRef.current();
        } else if (!moveTimer) {
          moveTimer = setTimeout(() => {
            moveTimer = null;
            lastMoveRedraw = performance.now();
            createAllArrowMarkersRef.current();
          }, 250);
        }
      };

      map.on("zoomend", onZoomEnd);
      map.on("moveend", onMoveEnd);
      return () => {
        if (moveTimer) clearTimeout(moveTimer);
        map.off("zoomend", onZoomEnd);
        map.off("moveend", onMoveEnd);
      };
    }, [isRouteDrawn]);

    // Create arrows when route is drawn or arrow toggle changes
    useEffect(() => {
      if (isRouteDrawn && mapRef.current) {
        createAllArrowMarkers();
      }
    }, [isRouteDrawn, data, createAllArrowMarkers, effectiveShowArrows]);

    // Create MarkerPlayer
    useEffect(() => {
      if (!mapRef.current || !isRouteDrawn || data.length < 2) return;

      if (markerPlayerRef.current) {
        markerPlayerRef.current.remove();
      }

      const points: Point[] = data.map((d) => ({
        latlng: [d.latitude, d.longitude],
        course: d.course,
      }));

      const PLAYBACK_METERS_PER_SEC = 150;
      const distances: number[] = [];

      for (let i = 0; i < points.length - 1; i++) {
        const d = L.latLng(points[i].latlng).distanceTo(
          L.latLng(points[i + 1].latlng),
        );
        distances.push(d);
      }

      const adjustedDurations = distances.map((d) =>
        d === 0
          ? 0
          : Math.max(
              ((d / PLAYBACK_METERS_PER_SEC) * 1000) / playbackSpeed,
              MIN_SEGMENT_MS,
            ),
      );

      const player = new MarkerPlayer(
        mapRef.current,
        points,
        adjustedDurations,
        {
          icon: createVehicleIcon(),
        },
      );

      markerPlayerRef.current = player;
      currentAngleRef.current = data[0]?.course ?? 0;

      const vehicleMarker = player.marker;
      const badgeOffset: [number, number] =
        deviceCategory?.toUpperCase() === "BLE" ? [0, -18] : [0, -24];
      lastSpeedLabelRef.current = formatVehicleBadgeHtml(data[0]);

      if (vehicleMarker && showSpeedBadgeRef.current) {
        vehicleMarker.bindTooltip(lastSpeedLabelRef.current, {
          permanent: true,
          direction: "top",
          offset: badgeOffset,
          className: "vehicle-speed-tooltip",
        });
        vehicleMarker.openTooltip();
      }

      let lastProgressUpdate = 0;

      player.setOnUpdate((latlng, index) => {
        const map = mapRef.current;
        const isZooming = (map as unknown as { _animatingZoom?: boolean })
          ?._animatingZoom;
        const panNow = performance.now();
        if (
          map &&
          isAutoFollowRef.current &&
          !isUserInteractingRef.current &&
          !isZooming &&
          panNow >= flyToUntilRef.current &&
          panNow - lastAutoPanRef.current >= 160
        ) {
          const centerPx = map.latLngToContainerPoint(map.getCenter());
          const targetPx = map.latLngToContainerPoint(latlng);
          const distPx = Math.hypot(
            targetPx.x - centerPx.x,
            targetPx.y - centerPx.y,
          );

          if (distPx >= 1.5) {
            lastAutoPanRef.current = panNow;
            map.panTo(latlng, {
              animate: true,
              duration: 0.2,
              easeLinearity: 1,
              noMoveStart: true,
            });
          }
        }

        const nextSpeedLabel = formatVehicleBadgeHtml(data[index]);
        if (nextSpeedLabel !== lastSpeedLabelRef.current) {
          lastSpeedLabelRef.current = nextSpeedLabel;
          if (vehicleMarker && showSpeedBadgeRef.current) {
            vehicleMarker.setTooltipContent(nextSpeedLabel);
          }
        }

        // Bearing-based rotation (use segment endpoints & skip < 2m GPS noise)
        const prevPoint = data[index];
        const nextPoint = data[index + 1];

        if (prevPoint && nextPoint) {
          const segStart = L.latLng(prevPoint.latitude, prevPoint.longitude);
          const segEnd = L.latLng(nextPoint.latitude, nextPoint.longitude);
          if (segStart.distanceTo(segEnd) >= 2) {
            const bearing = getBearing(segStart, segEnd);
            smoothRotateVehicle(player.marker, bearing);
          }
        }

        // Throttled progress update (every 200ms)
        const now = performance.now();
        if (now - lastProgressUpdate > 200) {
          lastProgressUpdate = now;
          const percent = (index / (data.length - 1)) * 100;
          setProgress(percent);
          onProgressChange?.(percent);
        }
      });

      player.setOnComplete(() => {
        setIsPlaying(false);
        setProgress(100);
        onProgressChange?.(100);
      });

      setIsPlaying(false);
      setProgress(0);

      return () => {
        player.remove();
        markerPlayerRef.current = null;
      };
    }, [
      isRouteDrawn,
      data,
      deviceCategory,
      smoothRotateVehicle,
      createVehicleIcon,
      getBearing,
      onProgressChange,
    ]);

    // Stop markers
    useEffect(() => {
      if (!mapRef.current) return;

      stopMarkersRef.current.forEach((m) => m.remove());
      stopMarkersRef.current.clear();

      stops?.forEach((stop) => {
        const marker = L.marker([stop.lat, stop.lng], {
          icon: createStopIcon(stop.id === activeStopId),
          zIndexOffset: 800,
        }).addTo(mapRef.current!).bindPopup(`
<div style="
  font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
  padding: 8px 4px;
  min-width: 220px;
  line-height: 1.5;
  color: #374151;
">
  <div style="
    font-size: 14px;
    font-weight: 600;
    color: #111827;
    margin-bottom: 10px;
    padding-bottom: 8px;
    border-bottom: 1px solid #e5e7eb;
  ">
    Stop ${stop.id + 1}
  </div>
  <div style="font-size: 12px; margin-bottom: 10px;">
    <div style="display: grid; grid-template-columns: 80px 1fr; gap: 6px 8px;">
      <span style="color: #6b7280; font-weight: 500;">From:</span>
      <span style="color: #111827;">${new Date(stop.startTime).toLocaleString(
        "en-GB",
        { timeZone: "UTC" },
      )}</span>
      <span style="color: #6b7280; font-weight: 500;">To:</span>
      <span style="color: #111827;">${new Date(stop.endTime).toLocaleString(
        "en-GB",
        { timeZone: "UTC" },
      )}</span>
      <span style="color: #6b7280; font-weight: 500;">Duration:</span>
      <span style="color: #111827;">${stop.duration}</span>
      <span style="color: #6b7280; font-weight: 500;">Dist From Prev:</span>
      <span style="color: #111827;">${stop.distanceFromPrev.toFixed(2)} km</span>
    </div>
  </div>
  <div style="
    padding-top: 8px;
    border-top: 1px solid #e5e7eb;
    font-size: 12px;
  ">
    <div style="color: #6b7280; font-weight: 500; margin-bottom: 4px;">Address</div>
    <div style="color: #111827; line-height: 1.4;">${
      stopAddressMap[stop.id] ?? "Fetching address..."
    }</div>
  </div>
</div>
`);

        marker.on("click", () => {
          onStopClick?.(stop.id);
          marker.openPopup();
        });

        stopMarkersRef.current.set(stop.id, marker);
      });
    }, [stops, stopAddressMap, activeStopId, onStopClick]);

    useEffect(() => {
      if (activeStopId == null) return;

      const marker = stopMarkersRef.current.get(activeStopId);
      if (marker) {
        marker.openPopup();
        mapRef.current?.panTo(marker.getLatLng(), { animate: true });
      }
      stopMarkersRef.current.forEach((m, id) => {
        m.setIcon(createStopIcon(id === activeStopId));
      });
    }, [activeStopId]);

    // Sync always-on speed badge above vehicle marker when toggled
    useEffect(() => {
      showSpeedBadgeRef.current = showSpeedBadge;
      const vehicleMarker = markerPlayerRef.current?.marker;
      if (!vehicleMarker) return;

      const badgeOffset: [number, number] =
        deviceCategory?.toUpperCase() === "BLE" ? [0, -18] : [0, -24];

      vehicleMarker.unbindTooltip();
      if (showSpeedBadge) {
        vehicleMarker.bindTooltip(lastSpeedLabelRef.current, {
          permanent: true,
          direction: "top",
          offset: badgeOffset,
          className: "vehicle-speed-tooltip",
        });
        vehicleMarker.openTooltip();
      }
    }, [showSpeedBadge, deviceCategory]);

    // Handle speed changes — recompute distance-based durations
    useEffect(() => {
      if (!markerPlayerRef.current || data.length < 2) return;

      const PLAYBACK_METERS_PER_SEC = 150;
      const distances: number[] = [];

      for (let i = 0; i < data.length - 1; i++) {
        const d = L.latLng(data[i].latitude, data[i].longitude).distanceTo(
          L.latLng(data[i + 1].latitude, data[i + 1].longitude),
        );
        distances.push(d);
      }

      if (distances.length === 0) return;

      const durations = distances.map((d) =>
        d === 0
          ? 0
          : Math.max(
              ((d / PLAYBACK_METERS_PER_SEC) * 1000) / playbackSpeed,
              MIN_SEGMENT_MS,
            ),
      );

      markerPlayerRef.current.setDuration(durations);
    }, [playbackSpeed, data]);

    // Enhanced resize handler
    useEffect(() => {
      if (!mapRef.current) return;

      mapRef.current.invalidateSize();
      const timeout = setTimeout(() => {
        mapRef.current?.invalidateSize();
      }, 350);

      return () => clearTimeout(timeout);
    }, [isExpanded]);

    // Fullscreen management (CSS fullscreen with Escape key exit)
    const invalidateMapSizeSoon = useCallback(() => {
      invalidateTimersRef.current.forEach(clearTimeout);
      invalidateTimersRef.current = [];
      mapRef.current?.invalidateSize();
      invalidateTimersRef.current.push(
        setTimeout(() => {
          mapRef.current?.invalidateSize();
        }, 150),
        setTimeout(() => {
          mapRef.current?.invalidateSize();
        }, 450),
      );
    }, []);

    useEffect(() => {
      onFullscreenChange?.(isFullscreen);
      if (!isFullscreen) return;

      const prevOverflow = document.body.style.overflow;
      document.body.style.overflow = "hidden";

      const handleKeyDown = (e: KeyboardEvent) => {
        if (e.key === "Escape") {
          setIsFullscreen(false);
          invalidateMapSizeSoon();
        }
      };

      document.addEventListener("keydown", handleKeyDown);
      return () => {
        document.body.style.overflow = prevOverflow;
        document.removeEventListener("keydown", handleKeyDown);
      };
    }, [isFullscreen, invalidateMapSizeSoon, onFullscreenChange]);

    const toggleFullscreen = useCallback(() => {
      setIsFullscreen((prev) => !prev);
      invalidateMapSizeSoon();
    }, [invalidateMapSizeSoon]);

    // Playback controls
    const handlePlayPause = useCallback(() => {
      if (!markerPlayerRef.current) {
        alert("Select vehicle and date range first.");
        return;
      }

      if (isPlaying) {
        markerPlayerRef.current.pause();
        setIsPlaying(false);
        const currentIdx = markerPlayerRef.current.currentIndex;
        const percent =
          data.length > 1 ? (currentIdx / (data.length - 1)) * 100 : 0;
        onProgressChange?.(percent);
      } else {
        isAutoFollowRef.current = true;
        setIsAutoFollow(true);
        markerPlayerRef.current.start();
        setIsPlaying(true);
      }
    }, [isPlaying, data.length, onProgressChange]);

    const handleStop = useCallback(() => {
      if (!markerPlayerRef.current) {
        alert("Select vehicle and date range first.");
        return;
      }
      markerPlayerRef.current.stop();
      setIsPlaying(false);
      setProgress(0);
      onProgressChange?.(0);
      currentAngleRef.current = data[0]?.course ?? 0;
      const nextBadge = formatVehicleBadgeHtml(data[0]);
      lastSpeedLabelRef.current = nextBadge;
      if (showSpeedBadgeRef.current) {
        markerPlayerRef.current.marker?.setTooltipContent(nextBadge);
      }
      isAutoFollowRef.current = true;
      setIsAutoFollow(true);
    }, [data, onProgressChange, formatVehicleBadgeHtml]);

    const handleFollowVehicle = useCallback(() => {
      isAutoFollowRef.current = true;
      setIsAutoFollow(true);
      const map = mapRef.current;
      if (!map) return;

      const marker = markerPlayerRef.current?.marker;
      const target: L.LatLngExpression | null = marker
        ? marker.getLatLng()
        : data.length > 0
          ? [data[0].latitude, data[0].longitude]
          : null;

      if (!target) return;

      if (!map.getBounds().contains(target)) {
        flyToUntilRef.current = performance.now() + 950;
        map.flyTo(target, Math.max(map.getZoom(), 15), {
          duration: 0.9,
          easeLinearity: 0.2,
        });
      } else {
        flyToUntilRef.current = performance.now() + 800;
        map.panTo(target, {
          animate: true,
          duration: 0.75,
          easeLinearity: 0.15,
        });
      }
    }, [data]);

    const handleSpeedChange = useCallback((speed: number) => {
      if (!markerPlayerRef.current) return;
      setPlaybackSpeed(speed);
    }, []);

    const handleProgressChange = useCallback(
      (value: number) => {
        if (!markerPlayerRef.current || !data.length) {
          alert("Select vehicle and date range first.");
          return;
        }

        markerPlayerRef.current.setProgress(value);
        setProgress(value);

        const markerPos = markerPlayerRef.current.marker.getLatLng();

        let closestIndex = 0;
        let minDist = Infinity;

        for (let i = 0; i < data.length; i++) {
          const dist = L.latLng(data[i].latitude, data[i].longitude).distanceTo(
            markerPos,
          );
          if (dist < minDist) {
            minDist = dist;
            closestIndex = i;
          }
        }

        currentAngleRef.current = data[closestIndex].course;

        const nextBadge = formatVehicleBadgeHtml(data[closestIndex]);
        if (nextBadge !== lastSpeedLabelRef.current) {
          lastSpeedLabelRef.current = nextBadge;
          if (showSpeedBadgeRef.current) {
            markerPlayerRef.current.marker?.setTooltipContent(nextBadge);
          }
        }
      },
      [data, formatVehicleBadgeHtml],
    );

    // Expose seekToProgress for external callers (e.g. graph click)
    useImperativeHandle(ref, () => ({
      seekToProgress(progressValue: number) {
        handleProgressChange(progressValue);
        onProgressChange?.(progressValue);
      },
    }));

    return (
      <div
        ref={wrapperRef}
        className={
          isFullscreen
            ? "fixed inset-0 z-[9990] w-screen h-[100dvh] bg-background overflow-hidden"
            : "relative z-0 isolate w-full h-full rounded-t-lg overflow-hidden border border-border bg-card shadow-[var(--shadow-panel)]"
        }
      >
        <div ref={mapContainerRef} className="w-full h-full" />
        <PlaybackControls
          handlePlayPause={handlePlayPause}
          handleProgressChange={handleProgressChange}
          handleSpeedChange={handleSpeedChange}
          playbackSpeed={playbackSpeed}
          progress={progress}
          handleStop={handleStop}
          isPlaying={isPlaying}
          historyData={data}
          isExpanded={isExpanded || false}
          isFullscreen={isFullscreen}
          onToggleFullscreen={toggleFullscreen}
        />
        <TooltipProvider delayDuration={150}>
          <div className="absolute top-20 left-4 flex flex-col gap-1.5 p-1.5 rounded-xl bg-card/85 backdrop-blur-md border border-border/80 shadow-lg z-[1000]">
            {/* Satellite Toggle */}
            <Tooltip>
              <TooltipTrigger asChild>
                <button
                  type="button"
                  className={`w-9 h-9 cursor-pointer rounded-lg flex items-center justify-center transition-colors ${
                    isSatelliteView
                      ? "bg-primary text-primary-foreground hover:bg-primary/90 shadow-sm"
                      : "text-foreground hover:bg-secondary/80"
                  }`}
                  onClick={() => setIsSatelliteView(!isSatelliteView)}
                  aria-label={isSatelliteView ? "Normal Map" : "Satellite View"}
                >
                  <svg
                    xmlns="http://www.w3.org/2000/svg"
                    width="18"
                    height="18"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  >
                    {isSatelliteView ? (
                      <>
                        <path d="M3 6h4l2 2h8l2-2h2v10H3V6z" />
                        <path d="M7 6v12" />
                        <path d="M11 6v12" />
                        <path d="M15 6v12" />
                      </>
                    ) : (
                      <Satellite />
                    )}
                  </svg>
                </button>
              </TooltipTrigger>
              <TooltipContent
                side="right"
                className="z-[100000]"
                style={{ zIndex: 100000 }}
              >
                {isSatelliteView ? "Normal Map" : "Satellite View"}
              </TooltipContent>
            </Tooltip>

            {/* Traffic Toggle */}
            <Tooltip>
              <TooltipTrigger asChild>
                <button
                  type="button"
                  className={`w-9 h-9 cursor-pointer rounded-lg flex items-center justify-center transition-colors ${
                    showTraffic
                      ? "bg-primary text-primary-foreground hover:bg-primary/90 shadow-sm"
                      : "text-foreground hover:bg-secondary/80"
                  }`}
                  onClick={() => setShowTraffic(!showTraffic)}
                  aria-label={showTraffic ? "Hide Traffic" : "Show Traffic"}
                >
                  <LiaTrafficLightSolid className="w-5 h-5" />
                </button>
              </TooltipTrigger>
              <TooltipContent
                side="right"
                className="z-[100000]"
                style={{ zIndex: 100000 }}
              >
                {showTraffic ? "Hide Traffic" : "Show Traffic"}
              </TooltipContent>
            </Tooltip>

            {/* Divider */}
            <div className="w-full h-px bg-border/80 my-0.5" />

            {/* Zoom In */}
            <Tooltip>
              <TooltipTrigger asChild>
                <button
                  type="button"
                  className="w-9 h-9 text-foreground cursor-pointer rounded-lg flex items-center justify-center hover:bg-secondary/80 transition-colors"
                  onClick={() => mapRef.current?.zoomIn()}
                  aria-label="Zoom In"
                >
                  <svg
                    xmlns="http://www.w3.org/2000/svg"
                    width="18"
                    height="18"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  >
                    <line x1="12" y1="5" x2="12" y2="19" />
                    <line x1="5" y1="12" x2="19" y2="12" />
                  </svg>
                </button>
              </TooltipTrigger>
              <TooltipContent
                side="right"
                className="z-[100000]"
                style={{ zIndex: 100000 }}
              >
                Zoom In
              </TooltipContent>
            </Tooltip>

            {/* Zoom Out */}
            <Tooltip>
              <TooltipTrigger asChild>
                <button
                  type="button"
                  className="w-9 h-9 text-foreground cursor-pointer rounded-lg flex items-center justify-center hover:bg-secondary/80 transition-colors"
                  onClick={() => mapRef.current?.zoomOut()}
                  aria-label="Zoom Out"
                >
                  <svg
                    xmlns="http://www.w3.org/2000/svg"
                    width="18"
                    height="18"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  >
                    <line x1="5" y1="12" x2="19" y2="12" />
                  </svg>
                </button>
              </TooltipTrigger>
              <TooltipContent
                side="right"
                className="z-[100000]"
                style={{ zIndex: 100000 }}
              >
                Zoom Out
              </TooltipContent>
            </Tooltip>

            {/* Divider */}
            <div className="w-full h-px bg-border/80 my-0.5" />

            {/* Fullscreen Toggle */}
            <Tooltip>
              <TooltipTrigger asChild>
                <button
                  type="button"
                  className={`w-9 h-9 cursor-pointer rounded-lg flex items-center justify-center transition-colors ${
                    isFullscreen
                      ? "bg-primary text-primary-foreground hover:bg-primary/90 shadow-sm"
                      : "text-foreground hover:bg-secondary/80"
                  }`}
                  onClick={toggleFullscreen}
                  aria-label={isFullscreen ? "Exit Fullscreen" : "Fullscreen"}
                >
                  {isFullscreen ? (
                    <Minimize2 className="w-4 h-4" />
                  ) : (
                    <Maximize2 className="w-4 h-4" />
                  )}
                </button>
              </TooltipTrigger>
              <TooltipContent
                side="right"
                className="z-[100000]"
                style={{ zIndex: 100000 }}
              >
                {isFullscreen ? "Exit Fullscreen" : "Fullscreen"}
              </TooltipContent>
            </Tooltip>

            {/* Follow Vehicle / Re-center */}
            <Tooltip>
              <TooltipTrigger asChild>
                <button
                  type="button"
                  className={`w-9 h-9 cursor-pointer rounded-lg flex items-center justify-center transition-colors ${
                    isAutoFollow
                      ? "bg-primary text-primary-foreground hover:bg-primary/90 shadow-sm"
                      : "text-foreground hover:bg-secondary/80"
                  }`}
                  onClick={handleFollowVehicle}
                  aria-label={
                    isAutoFollow ? "Following Vehicle" : "Re-center on Vehicle"
                  }
                >
                  <LocateFixed className="w-4 h-4" />
                </button>
              </TooltipTrigger>
              <TooltipContent
                side="right"
                className="z-[100000]"
                style={{ zIndex: 100000 }}
              >
                {isAutoFollow ? "Following Vehicle" : "Re-center on Vehicle"}
              </TooltipContent>
            </Tooltip>

            {/* Toggle Always-On Vehicle Speed Badge */}
            <Tooltip>
              <TooltipTrigger asChild>
                <button
                  type="button"
                  className={`w-9 h-9 cursor-pointer rounded-lg flex items-center justify-center transition-colors ${
                    showSpeedBadge
                      ? "bg-primary text-primary-foreground hover:bg-primary/90 shadow-sm"
                      : "text-foreground hover:bg-secondary/80"
                  }`}
                  onClick={() => setShowSpeedBadge((prev) => !prev)}
                  aria-label={showSpeedBadge ? "Hide Speed" : "Show Speed"}
                >
                  <Gauge className="w-4 h-4" />
                </button>
              </TooltipTrigger>
              <TooltipContent
                side="right"
                className="z-[100000]"
                style={{ zIndex: 100000 }}
              >
                {showSpeedBadge ? "Hide Speed" : "Show Speed"}
              </TooltipContent>
            </Tooltip>

            {/* Toggle Route Direction Arrows */}
            <Tooltip>
              <TooltipTrigger asChild>
                <button
                  type="button"
                  className={`w-9 h-9 cursor-pointer rounded-lg flex items-center justify-center transition-colors ${
                    effectiveShowArrows
                      ? "bg-primary text-primary-foreground hover:bg-primary/90 shadow-sm"
                      : "text-foreground hover:bg-secondary/80"
                  }`}
                  onClick={handleToggleArrows}
                  aria-label={
                    effectiveShowArrows ? "Hide Arrows" : "Show Arrows"
                  }
                >
                  <Route className="w-4 h-4" />
                </button>
              </TooltipTrigger>
              <TooltipContent
                side="right"
                className="z-[100000]"
                style={{ zIndex: 100000 }}
              >
                {effectiveShowArrows ? "Hide Arrows" : "Show Arrows"}
              </TooltipContent>
            </Tooltip>
          </div>

          {/* Top-right Hide/Show Arrows pill button (visible in both normal and fullscreen map) */}
          <div className="absolute top-4 right-4 z-[1000]">
            <Tooltip>
              <TooltipTrigger asChild>
                <button
                  type="button"
                  onClick={handleToggleArrows}
                  aria-label={
                    effectiveShowArrows ? "Hide Arrows" : "Show Arrows"
                  }
                  className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border shadow-md backdrop-blur-md cursor-pointer transition-colors ${
                    effectiveShowArrows
                      ? "bg-card/90 text-foreground border-border/80 hover:bg-secondary/90"
                      : "bg-primary text-primary-foreground border-primary/80 hover:bg-primary/90"
                  }`}
                >
                  <Route className="w-3.5 h-3.5" />
                  <span>
                    {effectiveShowArrows ? "Hide Arrows" : "Show Arrows"}
                  </span>
                </button>
              </TooltipTrigger>
              <TooltipContent
                side="left"
                className="z-[100000]"
                style={{ zIndex: 100000 }}
              >
                {effectiveShowArrows
                  ? "Hide route direction arrows"
                  : "Show route direction arrows"}
              </TooltipContent>
            </Tooltip>
          </div>
        </TooltipProvider>
        <style jsx>{`
          .leaflet-tile-pane {
            background: #e5e7eb !important;
          }
          .course-arrow {
            background: transparent !important;
            border: none !important;
          }
          .vehicle-marker {
            background: transparent !important;
            border: none !important;
            transition: none !important;
          }
          .vehicle-rotator {
            will-change: transform;
            backface-visibility: hidden;
          }
          :global(.vehicle-speed-tooltip) {
            font-variant-numeric: tabular-nums;
            white-space: nowrap;
          }
          .green-flag,
          .red-flag {
            background: transparent !important;
            border: none !important;
          }
          input[type="range"]::-webkit-slider-thumb {
            appearance: none;
            width: 16px;
            height: 16px;
            background: #0ea5e9;
            border-radius: 50%;
            cursor: pointer;
            box-shadow: 0 2px 4px rgba(0, 0, 0, 0.2);
            transition: transform 0.2s;
          }
          input[type="range"]::-webkit-slider-thumb:hover {
            transform: scale(1.1);
          }
          input[type="range"]::-moz-range-thumb {
            width: 16px;
            height: 16px;
            background: #0ea5e9;
            border-radius: 50%;
            cursor: pointer;
            box-shadow: 0 2px 4px rgba(0, 0, 0, 0.2);
            border: none;
          }
        `}</style>
      </div>
    );
  },
);

VehicleMapInner.displayName = "VehicleMap";

export default React.memo(VehicleMapInner);
