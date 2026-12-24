'use client';

import { useEffect, useMemo } from 'react';
import L from 'leaflet';
import { MapContainer, Marker, TileLayer, useMap } from 'react-leaflet';
import { MAP_TILES } from '@simple/utils';

export type MapPinKind = 'car' | 'home';

const PIN_ICONS: Record<MapPinKind, string> = {
    car: '<path d="M19 17h2c.6 0 1-.4 1-1v-3c0-.9-.7-1.7-1.5-1.9C18.7 10.6 16 10 16 10s-1.3-1.4-2.2-2.3c-.5-.4-1.1-.7-1.8-.7H5c-.6 0-1.1.4-1.4.9l-1.4 2.9A3.7 3.7 0 0 0 2 12v4c0 .6.4 1 1 1h2"/><circle cx="7" cy="17" r="2"/><circle cx="17" cy="17" r="2"/>',
    home: '<path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><polyline points="9 22 9 12 15 12 15 22"/>',
};

/** Marcador con el color de la app. */
export function createMapPin(kind: MapPinKind): L.DivIcon {
    return L.divIcon({
        className: 'map-pin',
        html: `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${PIN_ICONS[kind]}</svg>`,
        iconSize: [32, 32],
        iconAnchor: [16, 38],
        popupAnchor: [0, -38],
    });
}

export function MapTiles() {
    return <TileLayer url={MAP_TILES.url} attribution={MAP_TILES.attribution} maxZoom={MAP_TILES.maxZoom} />;
}

function Recenter({ center, zoom }: { center: [number, number]; zoom: number }) {
    const map = useMap();
    useEffect(() => {
        map.setView(center, zoom, { animate: false });
        map.invalidateSize();
    }, [center, map, zoom]);
    return null;
}

/** Mapa de un solo punto. Leaflet necesita `window`: cargar con `dynamic(..., { ssr: false })`. */
export function LocationPinMap({ latitude, longitude, pin, className = 'relative h-52 w-full overflow-hidden rounded-xl border border-(--border)' }: {
    latitude: number;
    longitude: number;
    pin: MapPinKind;
    className?: string;
}) {
    const center = useMemo<[number, number]>(() => [latitude, longitude], [latitude, longitude]);
    const icon = useMemo(() => createMapPin(pin), [pin]);

    return (
        <div className={className}>
            <MapContainer center={center} zoom={15} className="h-full w-full" scrollWheelZoom={false}>
                <MapTiles />
                <Marker position={center} icon={icon} />
                <Recenter center={center} zoom={15} />
            </MapContainer>
        </div>
    );
}
