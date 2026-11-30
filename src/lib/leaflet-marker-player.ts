// MarkerPlayer.ts
import L, { Marker, latLng, Util } from "leaflet";
import type { Map, MarkerOptions } from "leaflet";
import { PlayerState, Point, Duration } from "@/types/marker-player.types";

export class MarkerPlayer {
  public marker: Marker;
  private map?: Map;

  private points: Point[];
  private durations: number[];
  private accDurations: number[];
  private totalDuration: number;

  private state = PlayerState.NOT_STARTED;

  public currentIndex = 0;
  private startTimestamp = 0;
  private pauseTimestamp = 0;
  private animId = 0;
  private animRequested = false;

  private onUpdate?: (latlng: L.LatLng, index: number) => void;
  private onComplete?: () => void;

  setOnUpdate(cb: (latlng: L.LatLng, index: number) => void) {
    this.onUpdate = cb;
  }

  setOnComplete(cb: () => void) {
    this.onComplete = cb;
  }

  constructor(
    map: Map,
    rawPoints: Point[],
    duration: Duration,
    options?: MarkerOptions
  ) {
    this.map = map;
    this.points = rawPoints;
    this.marker = L.marker(this.points[0].latlng, options).addTo(map);

    [this.durations, this.accDurations, this.totalDuration] =
      this.createDurations(this.points, duration);
  }

  /* ---------------- PUBLIC API ---------------- */

  start() {
    if (this.state === PlayerState.RUNNING) return;

    if (this.state === PlayerState.PAUSED) {
      this.resume();
      return;
    }

    this.state = PlayerState.RUNNING;
    this.currentIndex = 0;
    this.startTimestamp = 0;
    this.marker.setLatLng(this.points[0].latlng);
    this.animRequested = true;

    this.animId = Util.requestAnimFrame(this.animate, this);
  }

  pause() {
    if (this.state !== PlayerState.RUNNING) return;
    this.state = PlayerState.PAUSED;
    this.pauseTimestamp = performance.now();
    Util.cancelAnimFrame(this.animId);
    this.animRequested = false;
  }

  resume() {
    if (this.state !== PlayerState.PAUSED) return;

    this.state = PlayerState.RUNNING;

    // Shift startTimestamp forward by pause duration so marker resumes from exact spot
    if (this.startTimestamp > 0 && this.pauseTimestamp > 0) {
      this.startTimestamp += performance.now() - this.pauseTimestamp;
    } else {
      this.startTimestamp = 0;
    }
    this.pauseTimestamp = 0;

    this.animRequested = true;
    this.animId = Util.requestAnimFrame(this.animate, this);
  }

  stop() {
    this.state = PlayerState.ENDED;
    Util.cancelAnimFrame(this.animId);
    this.animRequested = false;
    this.currentIndex = 0;
    this.startTimestamp = 0;
    this.pauseTimestamp = 0;
    this.marker.setLatLng(this.points[0].latlng);
    if (this.onComplete) {
      this.onComplete();
    }
  }

  private finish() {
    this.state = PlayerState.ENDED;
    Util.cancelAnimFrame(this.animId);
    this.animRequested = false;
    const lastIndex = this.points.length - 1;
    this.currentIndex = lastIndex;
    this.startTimestamp = 0;
    this.pauseTimestamp = 0;
    this.marker.setLatLng(this.points[lastIndex].latlng);
    this.onUpdate?.(this.marker.getLatLng(), lastIndex);
    this.onComplete?.();
  }

  setProgress(percent: number) {
    percent = Math.min(100, Math.max(0, percent));
    const targetTime = (this.totalDuration * percent) / 100;

    let index = 0;
    while (
      index < this.accDurations.length &&
      this.accDurations[index] < targetTime
    ) {
      index++;
    }

    this.currentIndex = Math.min(index, this.points.length - 1);
    this.startTimestamp = 0;
    this.pauseTimestamp = 0;
    this.marker.setLatLng(this.points[this.currentIndex].latlng);

    this.onUpdate?.(this.marker.getLatLng(), this.currentIndex);
  }

  setDuration(newDurations: number[]) {
    if (!newDurations || newDurations.length === 0) return;

    const now = performance.now();
    const oldDuration = this.durations[this.currentIndex] || 0;
    let ratio = 0;

    if (oldDuration > 0 && this.startTimestamp > 0) {
      const refTime =
        this.state === PlayerState.PAUSED && this.pauseTimestamp > 0
          ? this.pauseTimestamp
          : now;
      ratio = Math.min(1, Math.max(0, (refTime - this.startTimestamp) / oldDuration));
    }

    // Ensure durations match points length
    const expectedLength = this.points.length - 1;
    if (newDurations.length !== expectedLength) {
      console.warn(
        `Duration array length mismatch: expected ${expectedLength}, got ${newDurations.length}`
      );
      if (newDurations.length > expectedLength) {
        newDurations = newDurations.slice(0, expectedLength);
      }
    }

    this.durations = newDurations;

    // Rebuild accumulated durations
    this.accDurations = [];
    let sum = 0;
    for (let i = 0; i < newDurations.length; i++) {
      sum += newDurations[i];
      this.accDurations.push(sum);
    }

    this.totalDuration = sum;

    // Preserve exact interpolation progress within the current segment
    const newSegmentDuration = this.durations[this.currentIndex] || 0;
    if (this.state === PlayerState.RUNNING && this.startTimestamp > 0) {
      this.startTimestamp = now - ratio * newSegmentDuration;
    } else if (
      this.state === PlayerState.PAUSED &&
      this.startTimestamp > 0 &&
      this.pauseTimestamp > 0
    ) {
      this.startTimestamp = this.pauseTimestamp - ratio * newSegmentDuration;
    } else {
      this.startTimestamp = 0;
    }
  }

  getProgress(): number {
    if (this.currentIndex === 0 && !this.startTimestamp) return 0;
    if (this.currentIndex >= this.points.length - 1) return 100;

    const accTime =
      this.currentIndex > 0 ? this.accDurations[this.currentIndex - 1] : 0;
    return this.totalDuration > 0 ? (accTime / this.totalDuration) * 100 : 0;
  }

  remove() {
    this.animRequested = false;
    Util.cancelAnimFrame(this.animId);
    this.marker.remove();
  }

  /* ---------------- ANIMATION ---------------- */

  private animate = (timestamp: number) => {
    if (!this.animRequested || this.state !== PlayerState.RUNNING) return;

    if (!this.startTimestamp) {
      this.startTimestamp = timestamp;
    }

    let elapsed = timestamp - this.startTimestamp;

    // Advance across all segments completed during this frame (smooth on dense tracks & high speeds)
    while (this.currentIndex < this.points.length - 1) {
      const segDur = this.durations[this.currentIndex];
      if (segDur === undefined || segDur <= 0) {
        this.currentIndex++;
        continue;
      }
      if (elapsed >= segDur) {
        elapsed -= segDur;
        this.startTimestamp += segDur;
        this.currentIndex++;
      } else {
        break;
      }
    }

    if (this.currentIndex >= this.points.length - 1) {
      this.finish();
      return;
    }

    const duration = this.durations[this.currentIndex];
    const p1 = latLng(this.points[this.currentIndex].latlng);
    const p2 = latLng(this.points[this.currentIndex + 1].latlng);

    const r = duration > 0 ? elapsed / duration : 0;
    const pos = latLng(
      p1.lat + r * (p2.lat - p1.lat),
      p1.lng + r * (p2.lng - p1.lng)
    );

    this.marker.setLatLng(pos);

    // Apply exact floating-point pixel coordinates when not mid-zoom animation
    const iconEl = (this.marker as unknown as { _icon?: HTMLElement })._icon;
    const isZooming = (this.map as unknown as { _animatingZoom?: boolean })?._animatingZoom;
    if (iconEl && this.map && !isZooming) {
      const exactPt = this.map
        .project(pos, this.map.getZoom())
        .subtract(this.map.getPixelOrigin());
      iconEl.style.transform = `translate3d(${exactPt.x}px, ${exactPt.y}px, 0)`;
    }

    this.onUpdate?.(pos, this.currentIndex);

    this.animId = Util.requestAnimFrame(this.animate, this);
  };

  /* ---------------- DURATION UTILS ---------------- */

  private createDurations(points: Point[], duration: Duration) {
    if (Array.isArray(duration)) {
      const expectedLength = points.length - 1;
      let adjustedDuration = duration;

      if (duration.length !== expectedLength) {
        console.warn(
          `Duration array length mismatch: expected ${expectedLength}, got ${duration.length}`
        );
        if (duration.length < expectedLength) {
          const avgDuration =
            duration.reduce((a, b) => a + b, 0) / duration.length;
          adjustedDuration = [...duration];
          while (adjustedDuration.length < expectedLength) {
            adjustedDuration.push(avgDuration);
          }
        } else {
          adjustedDuration = duration.slice(0, expectedLength);
        }
      }

      const acc: number[] = [];
      let sum = 0;
      adjustedDuration.forEach((d) => acc.push((sum += d)));
      return [adjustedDuration, acc, sum];
    }

    let totalDistance = 0;
    const distances = [];

    for (let i = 0; i < points.length - 1; i++) {
      const d = latLng(points[i].latlng).distanceTo(points[i + 1].latlng);
      distances.push(d);
      totalDistance += d;
    }

    const ratio = totalDistance === 0 ? 0 : duration / totalDistance;

    const durs = distances.map((d) => Math.max(d * ratio, 0.1));
    const acc: number[] = [];
    let sum = 0;

    durs.forEach((d) => acc.push((sum += d)));

    return [durs, acc, duration];
  }
}
