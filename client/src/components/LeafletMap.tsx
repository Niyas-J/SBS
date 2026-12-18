import React, { useEffect, useRef } from 'react';
import L from 'leaflet';
import type { GpsCoordinatePoint, GpsStatus } from '../types/protocol';

interface LeafletMapProps {
  valid: boolean;
  status: GpsStatus;
  lat: number | null;
  lng: number | null;
  history: GpsCoordinatePoint[];
  zoom: number;
  centerTrigger: number;
}

export const LeafletMap: React.FC<LeafletMapProps> = ({
  valid,
  status,
  lat,
  lng,
  history,
  zoom,
  centerTrigger,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const markerRef = useRef<L.CircleMarker | null>(null);
  const polylineRef = useRef<L.Polyline | null>(null);

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const map = L.map(containerRef.current, {
      center: [28.6139, 77.209],
      zoom,
      zoomControl: false,
    });

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap contributors',
      maxZoom: 19,
    }).addTo(map);

    mapRef.current = map;

    return () => {
      map.remove();
      mapRef.current = null;
      markerRef.current = null;
      polylineRef.current = null;
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    map.setZoom(zoom);
  }, [zoom]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    if (valid && lat !== null && lng !== null) {
      const pos: L.LatLngExpression = [lat, lng];

      if (!markerRef.current) {
        markerRef.current = L.circleMarker(pos, {
          radius: 10,
          color: '#FFFFFF',
          weight: 3,
          fillColor: '#0071E3',
          fillOpacity: 1,
        }).addTo(map);
      } else {
        markerRef.current.setLatLng(pos);
      }
      markerRef.current.bindPopup(`Device Position<br/>${lat.toFixed(6)}, ${lng.toFixed(6)}`);

      const pts: L.LatLngExpression[] = history.map((h) => [h.lat, h.lng]);
      if (pts.length >= 2) {
        if (!polylineRef.current) {
          polylineRef.current = L.polyline(pts, {
            color: '#0071E3',
            weight: 3,
            opacity: 0.65,
          }).addTo(map);
        } else {
          polylineRef.current.setLatLngs(pts);
        }
      }

      map.setView(pos, map.getZoom(), { animate: true });
    } else {
      if (markerRef.current) {
        markerRef.current.remove();
        markerRef.current = null;
      }
      if (polylineRef.current) {
        polylineRef.current.remove();
        polylineRef.current = null;
      }
    }
  }, [valid, lat, lng, history]);

  useEffect(() => {
    const map = mapRef.current;
    if (map && valid && lat !== null && lng !== null) {
      map.setView([lat, lng], zoom, { animate: true });
    }
  }, [centerTrigger]);

  return (
    <div className="relative w-full h-[380px] sm:h-[440px] rounded-2xl overflow-hidden border border-black/[0.08] bg-[#F5F5F7]">
      <div ref={containerRef} className="w-full h-full z-0" />
      {(!valid || lat === null || lng === null) && (
        <div className="absolute inset-0 z-10 bg-white/85 backdrop-blur-sm flex flex-col items-center justify-center p-6 text-center">
          <div className="w-12 h-12 rounded-2xl bg-[#F5F5F7] border border-black/[0.07] flex items-center justify-center mb-3">
            <span className="w-3 h-3 rounded-full bg-amber-500 animate-pulse" />
          </div>
          <div className="text-[15px] font-semibold text-[#1D1D1F]">
            {status === 'searching'
              ? 'Searching for GPS Satellites...'
              : status === 'connected'
                ? 'GPS Module Connected — Awaiting Valid Fix'
                : 'GPS Location Unavailable'}
          </div>
          <p className="text-[13px] text-[#6E6E73] max-w-md mt-1">
            No fabricated coordinates are shown. Connect the NEO-6M GPS module with clear sky visibility or enable GPS simulation in Demo Mode.
          </p>
        </div>
      )}
    </div>
  );
};
