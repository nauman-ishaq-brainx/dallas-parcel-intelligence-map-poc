import { useEffect, useRef } from "react";
import mapboxgl from "mapbox-gl";
import MapboxDraw from "@mapbox/mapbox-gl-draw";
import type { Feature, Polygon } from "geojson";
import type { ParcelCollection, ParcelFeature } from "../types";

mapboxgl.accessToken = import.meta.env.VITE_MAPBOX_ACCESS_TOKEN ?? "";

const DALLAS_CENTER: mapboxgl.LngLatLike = [-96.797, 32.848];

export interface MapViewProps {
  parcels: ParcelCollection | null;
  showCompNew: boolean;
  showCompLand: boolean;
  onParcelClick: (feature: ParcelFeature) => void;
  onDrawComplete: (polygon: Feature<Polygon> | null) => void;
  drawEnabled: boolean;
  /** Increment to clear Mapbox Draw geometries */
  drawReset: number;
}

export function MapView({
  parcels,
  showCompNew,
  showCompLand,
  onParcelClick,
  onDrawComplete,
  drawEnabled,
  drawReset,
}: MapViewProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<mapboxgl.Map | null>(null);
  const drawRef = useRef<MapboxDraw | null>(null);
  const onParcelClickRef = useRef(onParcelClick);
  onParcelClickRef.current = onParcelClick;

  useEffect(() => {
    if (!containerRef.current) return;
    if (!mapboxgl.accessToken) {
      containerRef.current.innerHTML =
        "<div style=\"padding:16px;font-family:system-ui\">Missing VITE_MAPBOX_ACCESS_TOKEN in .env</div>";
      return;
    }

    const map = new mapboxgl.Map({
      container: containerRef.current,
      style: "mapbox://styles/mapbox/light-v11",
      center: DALLAS_CENTER,
      zoom: 11,
      pitch: 0,
    });

    const draw = new MapboxDraw({
      displayControlsDefault: false,
      controls: {},
      defaultMode: "simple_select",
    });

    map.addControl(new mapboxgl.NavigationControl({ visualizePitch: false }));
    map.addControl(draw, "top-left");

    map.on("load", () => {
      map.addSource("parcels", {
        type: "geojson",
        data: { type: "FeatureCollection", features: [] },
      });

      map.addLayer({
        id: "parcels-fill",
        type: "fill",
        source: "parcels",
        paint: {
          "fill-color": buildFillColorExpr(showCompNew, showCompLand),
          "fill-opacity": 0.72,
        },
      });

      map.addLayer({
        id: "parcels-outline",
        type: "line",
        source: "parcels",
        paint: {
          "line-color": "#0f172a",
          "line-width": ["interpolate", ["linear"], ["zoom"], 10, 0.8, 14, 2, 18, 3],
          "line-opacity": 0.95,
        },
      });

      map.on("click", "parcels-fill", (e) => {
        const f = e.features?.[0] as ParcelFeature | undefined;
        if (f?.properties) onParcelClickRef.current(f);
      });

      map.on("mouseenter", "parcels-fill", () => {
        map.getCanvas().style.cursor = "pointer";
      });
      map.on("mouseleave", "parcels-fill", () => {
        map.getCanvas().style.cursor = "";
      });
    });

    mapRef.current = map;
    drawRef.current = draw;

    return () => {
      map.remove();
      mapRef.current = null;
      drawRef.current = null;
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !parcels) return;

    const apply = () => {
      const src = map.getSource("parcels") as mapboxgl.GeoJSONSource | undefined;
      if (!src) return;
      src.setData(parcels);
      const bounds = new mapboxgl.LngLatBounds();
      let n = 0;
      for (const f of parcels.features) {
        const g = f.geometry;
        if (!g) continue;
        if (g.type === "Polygon") {
          for (const ring of g.coordinates) {
            for (const c of ring) {
              bounds.extend(c as [number, number]);
              n++;
            }
          }
        } else if (g.type === "MultiPolygon") {
          for (const poly of g.coordinates) {
            for (const ring of poly) {
              for (const c of ring) {
                bounds.extend(c as [number, number]);
                n++;
              }
            }
          }
        }
      }
      if (n > 0) map.fitBounds(bounds, { padding: 48, maxZoom: 15, duration: 0 });
    };

    if (map.isStyleLoaded()) apply();
    else map.once("load", apply);
  }, [parcels]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map?.isStyleLoaded()) return;
    if (!map.getLayer("parcels-fill")) return;
    map.setPaintProperty(
      "parcels-fill",
      "fill-color",
      buildFillColorExpr(showCompNew, showCompLand)
    );
  }, [showCompNew, showCompLand]);

  useEffect(() => {
    const map = mapRef.current;
    const draw = drawRef.current;
    if (!map || !draw) return;

    const syncFromDraw = () => {
      const fc = draw.getAll();
      const poly = fc.features.find((f) => f.geometry?.type === "Polygon") as
        | Feature<Polygon>
        | undefined;
      onDrawComplete(poly ?? null);
    };

    const onCreate = () => syncFromDraw();
    const onUpdate = () => syncFromDraw();
    const onDelete = () => onDrawComplete(null);

    map.on("draw.create", onCreate);
    map.on("draw.update", onUpdate);
    map.on("draw.delete", onDelete);

    return () => {
      map.off("draw.create", onCreate);
      map.off("draw.update", onUpdate);
      map.off("draw.delete", onDelete);
    };
  }, [onDrawComplete]);

  useEffect(() => {
    const map = mapRef.current;
    const draw = drawRef.current;
    if (!map || !draw) return;

    if (drawEnabled) {
      draw.changeMode("draw_polygon");
      map.getCanvas().style.cursor = "crosshair";
    } else {
      draw.changeMode("simple_select");
      map.getCanvas().style.cursor = "";
    }
  }, [drawEnabled]);

  useEffect(() => {
    const draw = drawRef.current;
    if (!draw || drawReset === 0) return;
    draw.deleteAll();
  }, [drawReset]);

  return <div ref={containerRef} className="map-canvas" />;
}

function buildFillColorExpr(
  showCompNew: boolean,
  showCompLand: boolean
): mapboxgl.ExpressionSpecification {
  return [
    "case",
    ["==", ["get", "__poc_acquisition"], "1"],
    "#2563eb",
    [
      "all",
      ["literal", showCompNew],
      ["==", ["get", "__poc_comp"], "new"],
    ],
    "#dc2626",
    [
      "all",
      ["literal", showCompLand],
      ["==", ["get", "__poc_comp"], "land"],
    ],
    "#15803d",
    ["==", ["get", "__poc_filter"], "pass"],
    "#22c55e",
    ["==", ["get", "__poc_filter"], "review"],
    "#facc15",
    ["==", ["get", "__poc_filter"], "fail"],
    "#f87171",
    "#94a3b8",
  ];
}
