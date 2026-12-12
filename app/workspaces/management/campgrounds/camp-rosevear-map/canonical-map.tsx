"use client";

import { useState } from "react";
import Link from "next/link";
import Image from "next/image";
import type { CanonicalMapScene293 } from "@/lib/build293/canonical-map.mjs";

const coordinates = (points: [number, number][]) =>
  points.map((p) => p.join(",")).join(" ");

export function CanonicalMap({ scene }: { scene: CanonicalMapScene293 }) {
  const [terrain, setTerrain] = useState(false);
  const [selected, setSelected] = useState("");
  const [zoom, setZoom] = useState(1);
  const [showDiagnostic, setShowDiagnostic] = useState(false);
  const entity = scene.entities.find((item) => item.key === selected);
  return (
    <div className="page-stack">
      <p>
        The earlier schematic has not passed visual acceptance. The coordinate
        diagnostic is optional; the gallery remains available.
      </p>
      <button
        type="button"
        className="button-secondary"
        aria-expanded={showDiagnostic}
        onClick={() => setShowDiagnostic((value) => !value)}
      >
        {showDiagnostic ? "Hide" : "Show"} coordinate diagnostic
      </button>
      {showDiagnostic ? (
        <div>
          <button
            type="button"
            className="button-secondary"
            aria-pressed={!terrain}
            onClick={() => setTerrain(false)}
          >
            Graphic diagnostic
          </button>
          <button
            type="button"
            className="button-secondary"
            aria-pressed={terrain}
            onClick={() => setTerrain(true)}
          >
            Terrain diagnostic
          </button>
          <button
            type="button"
            onClick={() => setZoom((n) => Math.max(1, n - 0.5))}
          >
            Zoom out
          </button>
          <button
            type="button"
            onClick={() => setZoom((n) => Math.min(5, n + 0.5))}
          >
            Zoom in
          </button>
        </div>
      ) : null}
      <label>
        Choose campsite, cabin or facility
        <select
          value={selected}
          onChange={(event) => setSelected(event.target.value)}
        >
          <option value="">Choose an object</option>
          {scene.entities.map((item) => (
            <option key={item.key} value={item.key}>
              {item.code} — {item.name}
            </option>
          ))}
        </select>
      </label>
      {showDiagnostic ? (
        <div style={{ overflow: "auto", maxHeight: "72vh" }}>
          <svg
            role="group"
            aria-label="Private fictional campground coordinate map"
            viewBox={`0 0 ${scene.width} ${scene.height}`}
            style={{
              width: `${zoom * 100}%`,
              display: "block",
              background: terrain ? "#526b43" : "#dce9ce",
            }}
          >
            {scene.roads.map((road, index) => (
              <polyline
                key={index}
                points={coordinates(road)}
                fill="none"
                stroke={terrain ? "#a59c8a" : "#f9fafb"}
                strokeWidth={8}
                strokeLinejoin="round"
                strokeLinecap="round"
              />
            ))}
            {scene.entities.map((item) => (
              <g key={item.key}>
                <polygon
                  points={coordinates(item.polygon)}
                  fill={
                    item.key === selected
                      ? "#f5b942"
                      : item.kind === "site"
                        ? terrain
                          ? "#a9b58a"
                          : "#c6d8a4"
                        : terrain
                          ? "#807263"
                          : "#d8b8a0"
                  }
                  stroke={item.key === selected ? "#fff" : "#334155"}
                  strokeWidth={item.key === selected ? 2.5 : 0.65}
                />
                {item.pad.length > 0 ? (
                  <polygon
                    points={coordinates(item.pad)}
                    fill={terrain ? "#c9bb9f" : "#e8d6b4"}
                  />
                ) : null}
                {terrain
                  ? item.trees.map((tree, index) => (
                      <g key={index} pointerEvents="none">
                        <circle
                          cx={tree.xy[0] + 1}
                          cy={tree.xy[1] + 1}
                          r={tree.radius}
                          fill="#263e2b"
                          opacity={0.6}
                        />
                        <circle
                          cx={tree.xy[0]}
                          cy={tree.xy[1]}
                          r={tree.radius}
                          fill="#416537"
                        />
                      </g>
                    ))
                  : null}
                <polygon
                  points={coordinates(item.polygon)}
                  fill="transparent"
                  role="button"
                  tabIndex={0}
                  aria-label={item.name}
                  aria-pressed={item.key === selected}
                  onClick={() => setSelected(item.key)}
                  onKeyDown={(event) => {
                    if (event.key === "Enter" || event.key === " ") {
                      event.preventDefault();
                      setSelected(item.key);
                    }
                  }}
                  style={{ cursor: "pointer" }}
                />
                <text
                  x={item.center[0]}
                  y={item.center[1]}
                  dy={-3}
                  fontSize={item.kind === "facility" ? 12 : 6}
                  fontWeight="bold"
                  textAnchor="middle"
                  fill="#fff"
                  stroke="#1b3025"
                  strokeWidth={0.8}
                  paintOrder="stroke"
                  pointerEvents="none"
                >
                  {item.code}
                </text>
              </g>
            ))}
            {entity ? (
              <circle
                cx={entity.center[0]}
                cy={entity.center[1]}
                r={4}
                fill="#e11d48"
                stroke="#fff"
                pointerEvents="none"
              />
            ) : null}
          </svg>
        </div>
      ) : null}
      {entity ? (
        <section aria-live="polite">
          <h2>
            {entity.code} — {entity.name}
          </h2>
          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))",
              gap: "1rem",
            }}
          >
            {entity.photos.map((photo) => (
              <figure key={photo.mediaId} style={{ margin: 0 }}>
                <Image
                  src={"/api/build293/private-gallery/" + photo.mediaId}
                  alt={entity.name + " — " + photo.perspective}
                  width={768}
                  height={512}
                  style={{ width: "100%", height: "auto" }}
                  unoptimized
                />
                <figcaption>{photo.perspective}</figcaption>
              </figure>
            ))}
          </div>
          <Link
            href={`/workspaces/management/campgrounds/camp-rosevear-gallery?entity=${encodeURIComponent(entity.key)}`}
          >
            Open the full linked gallery
          </Link>
        </section>
      ) : (
        <p>
          Select a campsite, cabin or facility to see its four linked
          photographs.
        </p>
      )}
    </div>
  );
}
