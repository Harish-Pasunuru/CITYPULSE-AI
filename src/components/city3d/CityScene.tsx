"use client";
/* eslint-disable react-hooks/immutability -- Three.js objects (texture offsets, instanced attributes) are
   imperative GPU resources that must be mutated inside useFrame/useLayoutEffect; this is the documented
   React Three Fiber pattern and does not affect React state. */

// React Three Fiber scene for the representative city. All city geometry is procedural (see
// buildCity.ts) and drawn with InstancedMesh. Simulation layers read the SAME SimulationResult used
// by every other module, at the selected timeline step. Weather is a visual layer only: it never
// changes the simulation, which stays deterministic.

import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import type { ThreeEvent } from "@react-three/fiber";
import { useFrame, useThree } from "@react-three/fiber";
import { Html, Line, OrbitControls, Sky } from "@react-three/drei";
import type {
  CameraCommand,
  CityModel,
  DepthClass,
  LayerState,
  ObjectSelection,
  RenderQuality,
  SimulationResult,
  VulnerabilityClass,
} from "@/lib/types";
import { classifyDepth, classifyRoadAccess, ROAD_ACCESS_COLORS, vulnerabilityClass } from "@/lib/risk";
import {
  BUILDING_KINDS,
  DEPTH_VISUAL_EXAGGERATION,
  METRES_PER_UNIT,
  WORLD_HALF,
  type CityGeometry,
  type InstanceItem,

} from "./buildCity";
import { ZONE_WORLD_UNITS } from "@/lib/simulation/zones";
import { cameraBus, DEFAULT_POSE, type CameraPose } from "./cameraSync";
import { buildGeographicMeshes } from "@/lib/geo/sceneMesh";
import type { GeographicDataset } from "@/lib/types";

export const VULN_COLORS: Record<VulnerabilityClass, string> = {
  Low: "#34d399",
  Moderate: "#fbbf24",
  High: "#f97316",
  Severe: "#ef4444",
};

export const WATER_COLORS: Record<DepthClass, string> = {
  Low: "#67e8f9",
  Moderate: "#38bdf8",
  High: "#2563eb",
  Severe: "#6d28d9",
};

const CAMERA_TARGETS = {
  iso: { pos: new THREE.Vector3(238, 196, 238), target: new THREE.Vector3(0, 0, 2) },
  top: { pos: new THREE.Vector3(0.01, 420, 0.01), target: new THREE.Vector3(0, 0, 0) },
  street: { pos: new THREE.Vector3(-116, 5, 5.5), target: new THREE.Vector3(-30, 1.6, 0) },
};

export interface WeatherState {
  /** 0–1 visual storm strength, derived from rainfall intensity and whether rain is falling now */
  rain: number;
  /** true while the simulated rain window is active */
  raining: boolean;
}

interface InstancedProps {
  items: InstanceItem[];
  kind?: "box" | "cylinder" | "sphere" | "cone";
  color?: string;
  colors?: string[];
  opacity?: number;
  transparent?: boolean;
  roughness?: number;
  metalness?: number;
  map?: THREE.Texture | null;
  normalMap?: THREE.Texture | null;
  clip?: THREE.Plane[] | null;
  emissive?: string;
  emissiveIntensity?: number;
  emissiveMap?: THREE.Texture | null;
  castShadow?: boolean;
  onPick?: (instanceId: number) => void;
}

/** Generic instanced mesh: one draw call for many identical-geometry items. */
function Instanced({
  items,
  kind = "box",
  color = "#ffffff",
  colors,
  opacity = 1,
  transparent = false,
  roughness = 0.8,
  metalness = 0.05,
  map = null,
  normalMap = null,
  clip = null,
  emissive,
  emissiveIntensity = 0.6,
  emissiveMap = null,
  castShadow = false,
  onPick,
}: InstancedProps) {
  const ref = useRef<THREE.InstancedMesh>(null);
  const count = items.length;

  useLayoutEffect(() => {
    const mesh = ref.current;
    if (!mesh || count === 0) return;
    const dummy = new THREE.Object3D();
    const col = new THREE.Color();
    for (let i = 0; i < count; i++) {
      const it = items[i];
      dummy.position.set(it.x, it.y, it.z);
      dummy.rotation.set(it.rx ?? 0, it.ry ?? 0, 0);
      dummy.scale.set(it.sx, it.sy, it.sz);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
      mesh.setColorAt(i, col.set(colors?.[i] ?? it.color ?? color));
    }
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    mesh.computeBoundingSphere();
  }, [items, colors, color, count]);

  if (count === 0) return null;

  const geometry =
    kind === "box" ? (
      <boxGeometry args={[1, 1, 1]} />
    ) : kind === "cylinder" ? (
      <cylinderGeometry args={[1, 1, 1, 12]} />
    ) : kind === "cone" ? (
      <coneGeometry args={[1, 1, 4]} />
    ) : (
      <sphereGeometry args={[1, 12, 9]} />
    );

  return (
    <instancedMesh
      ref={ref}
      args={[undefined, undefined, count]}
      castShadow={castShadow}
      receiveShadow
      frustumCulled={false}
      onClick={
        onPick
          ? (e: ThreeEvent<MouseEvent>) => {
              e.stopPropagation();
              if (e.instanceId !== undefined) onPick(e.instanceId);
            }
          : undefined
      }
      onPointerOver={onPick ? () => (document.body.style.cursor = "pointer") : undefined}
      onPointerOut={onPick ? () => (document.body.style.cursor = "auto") : undefined}
    >
      {geometry}
      <meshStandardMaterial
        color="#ffffff"
        roughness={roughness}
        metalness={metalness}
        transparent={transparent}
        opacity={opacity}
        map={map ?? undefined}
        normalMap={normalMap ?? undefined}
        clippingPlanes={clip ?? []}
        emissive={emissive ?? "#000000"}
        emissiveIntensity={emissive ? emissiveIntensity : 0}
        emissiveMap={emissiveMap ?? undefined}
        depthWrite={!transparent}
      />
    </instancedMesh>
  );
}

function useFacadeTexture(): THREE.Texture | null {
  return useMemo(() => {
    if (typeof document === "undefined") return null;
    const canvas = document.createElement("canvas");
    canvas.width = 128;
    canvas.height = 128;
    const g = canvas.getContext("2d");
    if (!g) return null;
    g.fillStyle = "#ffffff";
    g.fillRect(0, 0, 128, 128);
    g.fillStyle = "rgba(18, 38, 64, 0.86)";
    for (let y = 0; y < 6; y++) {
      for (let x = 0; x < 4; x++) g.fillRect(10 + x * 28, 10 + y * 20, 15, 11);
    }
    // pale window frames so the emissive map reads at night
    g.fillStyle = "rgba(255, 240, 200, 0.22)";
    for (let y = 0; y < 6; y++) {
      for (let x = 0; x < 4; x++) g.fillRect(10 + x * 28, 10 + y * 20, 15, 11);
    }
    g.fillStyle = "rgba(255,255,255,0.35)";
    g.fillRect(0, 124, 128, 4);
    const texture = new THREE.CanvasTexture(canvas);
    texture.wrapS = THREE.RepeatWrapping;
    texture.wrapT = THREE.RepeatWrapping;
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.anisotropy = 4;
    return texture;
  }, []);
}

function useRippleTexture(): THREE.Texture | null {
  return useMemo(() => {
    if (typeof document === "undefined") return null;
    const canvas = document.createElement("canvas");
    canvas.width = 256;
    canvas.height = 256;
    const g = canvas.getContext("2d");
    if (!g) return null;
    g.fillStyle = "#8080ff";
    g.fillRect(0, 0, 256, 256);
    const rng = (() => {
      let a = 1234567;
      return () => {
        a = (a * 16807) % 2147483647;
        return a / 2147483647;
      };
    })();
    for (let i = 0; i < 90; i++) {
      const x = rng() * 256;
      const y = rng() * 256;
      const r = 4 + rng() * 20;
      const grad = g.createRadialGradient(x, y, 0, x, y, r);
      grad.addColorStop(0, "rgba(150,150,255,0.55)");
      grad.addColorStop(0.5, "rgba(100,100,255,0.18)");
      grad.addColorStop(1, "rgba(128,128,255,0)");
      g.fillStyle = grad;
      g.beginPath();
      g.arc(x, y, r, 0, Math.PI * 2);
      g.fill();
    }
    const texture = new THREE.CanvasTexture(canvas);
    texture.wrapS = THREE.RepeatWrapping;
    texture.wrapT = THREE.RepeatWrapping;
    return texture;
  }, []);
}

function makeTerrain(geo: CityGeometry, elevationLayer: boolean, night: boolean): THREE.BufferGeometry {
  const g = new THREE.PlaneGeometry(WORLD_HALF * 2 + 20, WORLD_HALF * 2 + 20, 80, 80);
  g.rotateX(-Math.PI / 2);
  const pos = g.getAttribute("position") as THREE.BufferAttribute;
  const colors = new Float32Array(pos.count * 3);
  let minY = Infinity;
  let maxY = -Infinity;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    const y = geo.heightAt(x, z) + 0.035 * Math.sin(x * 0.21) * Math.cos(z * 0.17);
    pos.setY(i, y);
    minY = Math.min(minY, y);
    maxY = Math.max(maxY, y);
  }
  const low = new THREE.Color("#20465c");
  const high = new THREE.Color("#9a8a63");
  const dry = new THREE.Color("#5c6748");
  const lush = new THREE.Color("#2d6044");
  const c = new THREE.Color();
  const span = maxY - minY || 1;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    if (elevationLayer) {
      c.copy(low).lerp(high, (pos.getY(i) - minY) / span);
    } else {
      c.copy(dry).lerp(lush, Math.min(1, Math.max(0, geo.greenAt(x, z) * 2.2)));
    }
    if (night) c.multiplyScalar(0.62);
    colors[i * 3] = c.r;
    colors[i * 3 + 1] = c.g;
    colors[i * 3 + 2] = c.b;
  }
  g.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  g.computeVertexNormals();
  return g;
}

function Terrain({ geo, elevationLayer, night }: { geo: CityGeometry; elevationLayer: boolean; night: boolean }) {
  const geometry = useMemo(() => makeTerrain(geo, elevationLayer, night), [geo, elevationLayer, night]);
  useEffect(() => () => geometry.dispose(), [geometry]);
  return (
    <mesh geometry={geometry} receiveShadow>
      <meshStandardMaterial vertexColors roughness={0.94} metalness={0.02} />
    </mesh>
  );
}

interface BuildingsProps {
  geo: CityGeometry;
  city: CityModel;
  zoneVuln: VulnerabilityClass[] | null;
  onPick: (globalIndex: number) => void;
  shadows: boolean;
  night: boolean;
}

function Buildings({ geo, city, zoneVuln, onPick, shadows, night }: BuildingsProps) {
  const facade = useFacadeTexture();
  const groups = useMemo(() => {
    return BUILDING_KINDS.map((kind) => {
      const list = geo.buildings.filter((b) => b.kind === kind);
      const items: InstanceItem[] = list.map((b) => ({
        x: b.x,
        y: b.baseY + b.h / 2,
        z: b.z,
        sx: b.w,
        sy: b.h,
        sz: b.d,
        color: b.color,
      }));
      const parts = geo.buildingParts.filter((p) =>
        list.some((b) => Math.abs(b.x - p.x) < b.w * 1.6 && Math.abs(b.z - p.z) < b.d * 1.6),
      );
      return { kind, list, items, parts };
    }).filter((g) => g.items.length > 0);
  }, [geo]);

  const roofGroups = useMemo(() => {
    const pitched: CityGeometry["roofs"] = geo.roofs.filter((r) => r.kind === "pitched");
    const domes: CityGeometry["roofs"] = geo.roofs.filter((r) => r.kind === "dome");
    const slabs: CityGeometry["roofs"] = geo.roofs.filter((r) => r.kind === "tank");
    return {
      pitched: pitched.map<InstanceItem>((r) => ({ x: r.x, y: r.y + r.h / 2, z: r.z, sx: r.w * 1.12, sy: r.h, sz: r.d * 1.12, ry: Math.PI / 4, color: r.color })),
      domes: domes.map<InstanceItem>((r) => ({ x: r.x, y: r.y, z: r.z, sx: r.w * 0.46, sy: r.h, sz: r.d * 0.46, color: r.color })),
      slabs: slabs.map<InstanceItem>((r) => ({ x: r.x, y: r.y + r.h / 2, z: r.z, sx: r.w * 0.86, sy: r.h, sz: r.d * 0.86, color: "#b7c3cf" })),
    };
  }, [geo]);

  return (
    <>
      {groups.map((g) => {
        const isGlass = g.kind === "skyscraper" || g.kind === "office" || g.kind === "mall";
        const colors = zoneVuln ? g.list.map((b) => VULN_COLORS[zoneVuln[b.zoneIndex]]) : undefined;
        return (
          <group key={g.kind}>
            <Instanced
              items={g.items}
              colors={colors}
              map={facade}
              roughness={isGlass ? 0.3 : 0.72}
              metalness={isGlass ? 0.42 : 0.06}
              castShadow={shadows}
              onPick={(id) => onPick(g.list[id].index)}
              emissive={night ? "#ffd9a0" : undefined}
              emissiveMap={night ? facade : null}
              emissiveIntensity={night ? 0.85 : 0}
            />
            {g.parts.length > 0 ? (
              <Instanced
                items={g.parts.map((p) => ({ ...p, color: g.list[0].color }))}
                colors={zoneVuln ? g.parts.map((p) => VULN_COLORS[zoneVuln[nearestZone(geo, p.x, p.z)]]) : undefined}
                map={facade}
                roughness={isGlass ? 0.3 : 0.72}
                metalness={isGlass ? 0.42 : 0.06}
                castShadow={shadows}
                emissive={night ? "#ffd9a0" : undefined}
                emissiveMap={night ? facade : null}
                emissiveIntensity={night ? 0.7 : 0}
              />
            ) : null}
          </group>
        );
      })}
      <Instanced items={roofGroups.pitched} kind="cone" roughness={0.8} metalness={0.05} castShadow={shadows} />
      <Instanced items={roofGroups.domes} kind="sphere" roughness={0.55} metalness={0.1} castShadow={shadows} />
      <Instanced items={roofGroups.slabs} roughness={0.85} />
    </>
  );
}

function nearestZone(geo: CityGeometry, x: number, z: number): number {
  return geo.zoneIndexAt(x, z);
}

function Furniture({ geo, night, wet, shadows }: { geo: CityGeometry; night: boolean; wet: boolean; shadows: boolean }) {
  return (
    <>
      <Instanced items={geo.roads.length ? geo.parkTiles : []} color="#3f7d4f" roughness={1} />
      <Instanced items={geo.parkPaths} color="#c9b58c" roughness={0.9} />
      <Instanced items={geo.footpaths} color="#8b9aab" roughness={wet ? 0.35 : 0.85} metalness={wet ? 0.2 : 0.02} />
      <Instanced items={geo.zebra} color="#f8fafc" roughness={0.65} />
      <Instanced items={geo.laneMarks} color="#e2e8f0" roughness={0.55} />
      <Instanced items={geo.channelBanks} color="#8b9aab" roughness={0.9} />
      <Instanced items={geo.channels} color="#1d4ed8" roughness={0.12} metalness={0.35} transparent opacity={0.85} />
      <Instanced items={geo.lakeBanks} color="#7d8a72" roughness={1} />
      <Instanced items={geo.signals} color="#fde047" emissive={night ? "#facc15" : "#854d0e"} emissiveIntensity={night ? 1.1 : 0.35} />
      <Instanced items={geo.streetlights} color="#94a3b8" />
      {night ? (
        <Instanced
          items={geo.streetlights.filter((_, i) => i % 2 === 0).map((l) => ({ ...l, y: l.y + 0.35, sx: 0.16, sy: 0.12, sz: 0.16 }))}
          kind="sphere"
          color="#fef3c7"
          emissive="#fbbf24"
          emissiveIntensity={1.3}
          transparent
          opacity={0.9}
        />
      ) : null}
      <Instanced items={geo.busStops} color="#38bdf8" />
      <Instanced items={geo.parked} roughness={0.4} metalness={0.35} castShadow={shadows} />
      <Instanced items={geo.tanks} color="#94a3b8" metalness={0.4} roughness={0.5} />
      <Instanced items={geo.acUnits} color="#cbd5e1" />
      <Instanced items={geo.solar} color="#1e3a8a" metalness={0.55} roughness={0.2} />
      <Instanced items={geo.balconies} color="#e2e8f0" />
      <Instanced items={geo.entrances} color="#111c2b" emissive={night ? "#fde68a" : undefined} emissiveIntensity={0.4} />
      <Instanced items={geo.bridgeDecks} color="#64748b" castShadow={shadows} />
      <Instanced items={geo.bridgeRails} color="#cbd5e1" />
      <Instanced items={geo.pillars} color="#475569" castShadow={shadows} />
    </>
  );
}

function Trees({ geo, quality, night }: { geo: CityGeometry; quality: RenderQuality; night: boolean }) {
  const list = useMemo(() => (quality === "low" ? geo.trees.filter((_, i) => i % 2 === 0) : geo.trees), [geo, quality]);
  const trunks = useMemo<InstanceItem[]>(
    () => list.map((t) => ({ x: t.x, y: t.y + t.trunkH / 2, z: t.z, sx: 0.075, sy: t.trunkH, sz: 0.075, color: "#6b4f2a" })),
    [list],
  );
  const crowns = useMemo<InstanceItem[]>(
    () =>
      list.map((t) => ({
        x: t.x,
        y: t.y + t.trunkH + t.crownR * 0.72,
        z: t.z,
        sx: t.crownR,
        sy: t.crownR * 1.08,
        sz: t.crownR,
        color: t.tint,
      })),
    [list],
  );
  const highlight = night ? "#0b3b22" : undefined;
  return (
    <>
      <Instanced items={trunks} kind="cylinder" roughness={0.9} />
      <Instanced items={crowns} kind="sphere" roughness={0.88} color={night ? highlight : undefined} />
    </>
  );
}

function Ponds({ geo, night }: { geo: CityGeometry; night: boolean }) {
  const ripple = useRippleTexture();
  const items = useMemo<InstanceItem[]>(
    () => geo.ponds.map((p) => ({ x: p.x, y: p.y + 0.02, z: p.z, sx: p.r, sy: 0.07, sz: p.r, color: night ? "#123a86" : "#1d4ed8" })),
    [geo, night],
  );
  return <Instanced items={items} kind="cylinder" transparent opacity={0.82} roughness={0.06} metalness={0.45} normalMap={ripple} />;
}

function Roads({
  geo,
  city,
  result,
  step,
  layers,
  onPick,
  wet,
}: {
  geo: CityGeometry;
  city: CityModel;
  result: SimulationResult;
  step: number;
  layers: LayerState;
  onPick: (index: number) => void;
  wet: boolean;
}) {
  const colors = useMemo(() => {
    if (!layers.roadAccess) return undefined;
    const depths = result.steps[step].zoneDepthM;
    return geo.roads.map((seg) =>
      ROAD_ACCESS_COLORS[classifyRoadAccess(Math.max(0, (depths[seg.zoneIndex] ?? 0) + city.zones[seg.zoneIndex].roadOffsetM))],
    );
  }, [geo, city, result, step, layers.roadAccess]);
  return (
    <Instanced
      items={geo.roadItems}
      colors={colors}
      roughness={wet ? 0.22 : 0.85}
      metalness={wet ? 0.28 : 0.04}
      onPick={onPick}
      castShadow={false}
    />
  );
}

/** Transparent, reflective water with a gently animated level and ripple normals. */
function WaterLayer({
  geo,
  result,
  step,
  baseline,
  clip,
  show,
  ripple,
}: {
  geo: CityGeometry;
  result: SimulationResult;
  step: number;
  baseline: SimulationResult | null;
  clip: THREE.Plane[] | null;
  show: boolean;
  ripple: THREE.Texture | null;
}) {
  const depths = baseline ? baseline.steps[Math.min(step, baseline.steps.length - 1)].zoneDepthM : result.steps[step].zoneDepthM;
  const targets = useMemo(
    () => depths.map((d) => (d >= 0.004 ? (d / METRES_PER_UNIT) * DEPTH_VISUAL_EXAGGERATION : 0)),
    [depths],
  );
  const shallowRef = useRef<THREE.InstancedMesh>(null);
  const deepRef = useRef<THREE.InstancedMesh>(null);
  const current = useRef<number[]>(targets.map(() => 0));
  const grouped = useMemo(() => {
    const shallow: number[] = [];
    const deep: number[] = [];
    depths.forEach((d, i) => {
      if (targets[i] <= 0) return;
      if (classifyDepth(d) === "Moderate" || classifyDepth(d) === "Low") shallow.push(i);
      else deep.push(i);
    });
    return { shallow, deep };
  }, [depths, targets]);

  const dummy = useMemo(() => new THREE.Object3D(), []);
  const color = useMemo(() => new THREE.Color(), []);

  useLayoutEffect(() => {
    const colour = (mesh: THREE.InstancedMesh | null, indices: number[]) => {
      if (!mesh) return;
      indices.forEach((zoneIdx, k) => mesh.setColorAt(k, color.set(WATER_COLORS[classifyDepth(depths[zoneIdx])])));
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    };
    colour(shallowRef.current, grouped.shallow);
    colour(deepRef.current, grouped.deep);
  }, [grouped, depths, color]);

  useFrame((_, delta) => {
    const lerpAmount = Math.min(1, delta * 2.2);
    const write = (mesh: THREE.InstancedMesh | null, indices: number[]) => {
      if (!mesh) return;
      indices.forEach((zoneIdx, k) => {
        current.current[zoneIdx] += (targets[zoneIdx] - current.current[zoneIdx]) * lerpAmount;
        const h = Math.max(0.0005, current.current[zoneIdx]);
        const c = geo.zoneCenters[zoneIdx];
        dummy.position.set(c.x, c.y + h, c.z);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(ZONE_WORLD_UNITS - 0.6, h * 0.9, ZONE_WORLD_UNITS - 0.6);
        dummy.updateMatrix();
        mesh.setMatrixAt(k, dummy.matrix);
      });
      mesh.instanceMatrix.needsUpdate = true;
    };
    write(shallowRef.current, grouped.shallow);
    write(deepRef.current, grouped.deep);
    if (ripple) {
      ripple.offset.x = (ripple.offset.x + delta * 0.02) % 1;
      ripple.offset.y = (ripple.offset.y + delta * 0.013) % 1;
    }
  });

  if (!show || (grouped.shallow.length === 0 && grouped.deep.length === 0)) return null;
  return (
    <>
      {grouped.shallow.length > 0 ? (
      <instancedMesh ref={shallowRef} args={[undefined, undefined, Math.max(1, grouped.shallow.length)]} frustumCulled={false}>
        <boxGeometry args={[1, 1, 1]} />
        <meshPhysicalMaterial
          color="#ffffff"
          transparent
          opacity={0.34}
          roughness={0.08}
          metalness={0.12}
          clearcoat={1}
          clearcoatRoughness={0.05}
          normalMap={ripple ?? undefined}
          normalScale={new THREE.Vector2(0.6, 0.6)}
          clippingPlanes={clip ?? []}
          depthWrite={false}
        />
      </instancedMesh>
      ) : null}
      {grouped.deep.length > 0 ? (
      <instancedMesh ref={deepRef} args={[undefined, undefined, Math.max(1, grouped.deep.length)]} frustumCulled={false}>
        <boxGeometry args={[1, 1, 1]} />
        <meshPhysicalMaterial
          color="#ffffff"
          transparent
          opacity={0.62}
          roughness={0.05}
          metalness={0.2}
          clearcoat={1}
          clearcoatRoughness={0.04}
          normalMap={ripple ?? undefined}
          normalScale={new THREE.Vector2(0.75, 0.75)}
          clippingPlanes={clip ?? []}
          depthWrite={false}
        />
      </instancedMesh>
      ) : null}
    </>
  );
}

function RiskOverlay({
  geo,
  result,
  step,
  baseline,
  clip,
}: {
  geo: CityGeometry;
  result: SimulationResult;
  step: number;
  baseline: SimulationResult | null;
  clip: THREE.Plane[] | null;
}) {
  const depths = baseline ? baseline.steps[Math.min(step, baseline.steps.length - 1)].zoneDepthM : result.steps[step].zoneDepthM;
  const colors = depths.map((d) => {
    const cls = classifyDepth(d);
    return cls === "Low" ? "#22d3ee" : cls === "Moderate" ? "#fbbf24" : cls === "High" ? "#f97316" : "#ef4444";
  });
  const items = useMemo<InstanceItem[]>(
    () =>
      depths.map((d, i) => {
        const c = geo.zoneCenters[i];
        const show = classifyDepth(d) !== "Low";
        return { x: c.x, y: c.y + 0.14, z: c.z, sx: show ? ZONE_WORLD_UNITS - 2 : 0, sy: 0.02, sz: show ? ZONE_WORLD_UNITS - 2 : 0 };
      }),
    [depths, geo],
  );
  return <Instanced items={items} colors={colors} transparent opacity={0.22} roughness={1} clip={clip} />;
}

function DrainageNetwork({ geo, city, result }: { geo: CityGeometry; city: CityModel; result: SimulationResult }) {
  const outfall = geo.zoneCenters[geo.basinZoneIndex];
  const junctions = useMemo<InstanceItem[]>(
    () => geo.zoneCenters.map((c) => ({ x: c.x, y: c.y + 0.75, z: c.z, sx: 0.62, sy: 0.62, sz: 0.62, color: "#67e8f9" })),
    [geo],
  );
  return (
    <>
      {city.zones.map((z, i) => {
        if (i === geo.basinZoneIndex) return null;
        const util = result.zones[i].peakDrainUtilisation;
        const color = util < 0.5 ? "#34d399" : util < 0.85 ? "#fbbf24" : "#ef4444";
        const a = geo.zoneCenters[i];
        return (
          <Line
            key={z.id}
            points={[
              [a.x, a.y + 0.75, a.z],
              [outfall.x, outfall.y + 0.75, outfall.z],
            ]}
            color={color}
            lineWidth={1.4}
            transparent
            opacity={0.3}
            depthTest={false}
          />
        );
      })}
      <Instanced items={junctions} emissive="#22d3ee" kind="sphere" />
    </>
  );
}

function Interventions({ geo, result }: { geo: CityGeometry; result: SimulationResult }) {
  const iv = result.interventions;
  const hasAny = Object.values(iv).some((v) => v > 0);
  const basins = useMemo<InstanceItem[]>(
    () =>
      iv.additionalStorageM3PerZone > 0
        ? geo.zoneCenters.map((c) => ({ x: c.x - 15, y: c.y + 0.13, z: c.z - 15, sx: 12, sy: 0.16, sz: 12, color: "#22d3ee" }))
        : [],
    [geo, iv.additionalStorageM3PerZone],
  );
  const tanks = useMemo<InstanceItem[]>(
    () =>
      iv.harvestingM3PerHourPerZone > 0
        ? geo.tanks.filter((_, i) => i % 3 === 0).map((t) => ({ ...t, color: "#22d3ee" }))
        : [],
    [geo, iv.harvestingM3PerHourPerZone],
  );
  const permeable = useMemo<InstanceItem[]>(
    () =>
      iv.permeabilityIncreasePct > 0
        ? geo.zoneCenters.map((c) => ({ x: c.x, y: c.y + 0.1, z: c.z, sx: ZONE_WORLD_UNITS - 4, sy: 0.03, sz: ZONE_WORLD_UNITS - 4, color: "#a7f3d0" }))
        : [],
    [geo, iv.permeabilityIncreasePct],
  );
  const greenItems = useMemo<InstanceItem[]>(
    () =>
      iv.greenIncreasePct > 0
        ? geo.zoneCenters.map((c) => ({ x: c.x + 10, y: c.y + 0.11, z: c.z + 10, sx: 14, sy: 0.03, sz: 14, color: "#86efac" }))
        : [],
    [geo, iv.greenIncreasePct],
  );
  if (!hasAny) return null;
  return (
    <group>
      <Instanced items={basins} transparent opacity={0.5} roughness={0.2} metalness={0.2} emissive="#0e7490" />
      <Instanced items={tanks} kind="cylinder" transparent opacity={0.9} emissive="#0e7490" />
      <Instanced items={permeable} transparent opacity={Math.min(0.5, (iv.permeabilityIncreasePct / 100) * 1.5)} roughness={1} />
      <Instanced items={greenItems} transparent opacity={Math.min(0.5, (iv.greenIncreasePct / 100) * 2)} roughness={1} />
    </group>
  );
}

function Vehicles({ geo, reduce, quality }: { geo: CityGeometry; reduce: boolean; quality: RenderQuality }) {
  const specs = useMemo(() => (quality === "low" ? geo.vehicles.slice(0, 16) : geo.vehicles), [geo, quality]);
  const ref = useRef<THREE.InstancedMesh>(null);
  const dummy = useMemo(() => new THREE.Object3D(), []);

  const place = (t: number) => {
    const mesh = ref.current;
    if (!mesh) return;
    const L = WORLD_HALF * 2;
    specs.forEach((s, i) => {
      const raw = (t * s.speed + s.phase * L) % L;
      const along = s.dir === 1 ? raw - WORLD_HALF : WORLD_HALF - raw;
      const x = s.axis === "x" ? along : s.fixed;
      const z = s.axis === "x" ? s.fixed : along;
      dummy.position.set(x, geo.heightAt(x, z) + 0.26, z);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(s.axis === "x" ? 1.25 : 0.48, 0.34, s.axis === "x" ? 0.48 : 1.25);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
    });
    mesh.instanceMatrix.needsUpdate = true;
  };

  useLayoutEffect(() => {
    const mesh = ref.current;
    if (!mesh) return;
    const col = new THREE.Color();
    specs.forEach((s, i) => mesh.setColorAt(i, col.set(s.color)));
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    place(0);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [specs]);

  useFrame((state) => {
    if (reduce) return;
    place(state.clock.elapsedTime);
  });

  return (
    <instancedMesh ref={ref} args={[undefined, undefined, Math.max(1, specs.length)]} frustumCulled={false} castShadow>
      <boxGeometry args={[1, 1, 1]} />
      <meshStandardMaterial roughness={0.35} metalness={0.4} />
    </instancedMesh>
  );
}

/** Animated rain: GPU points falling in a box around the city. Count adapts to quality. */
function Rain({ intensity, quality, reduce }: { intensity: number; quality: RenderQuality; reduce: boolean }) {
  const count = quality === "low" ? 900 : quality === "high" ? 4200 : 2400;
  const pointsRef = useRef<THREE.Points>(null);
  const { positions, speeds } = useMemo(() => {
    const pos = new Float32Array(count * 3);
    const spd = new Float32Array(count);
    let seed = 987654321;
    const rand = () => {
      seed = (seed * 16807) % 2147483647;
      return seed / 2147483647;
    };
    for (let i = 0; i < count; i++) {
      pos[i * 3] = (rand() - 0.5) * 330;
      pos[i * 3 + 1] = rand() * 90 + 4;
      pos[i * 3 + 2] = (rand() - 0.5) * 330;
      spd[i] = 26 + rand() * 34;
    }
    return { positions: pos, speeds: spd };
  }, [count]);

  useFrame((_, delta) => {
    const points = pointsRef.current;
    if (!points || reduce) return;
    const arr = points.geometry.getAttribute("position") as THREE.BufferAttribute;
    const data = arr.array as Float32Array;
    for (let i = 0; i < count; i++) {
      data[i * 3 + 1] -= speeds[i] * delta * (0.6 + intensity * 1.8);
      if (data[i * 3 + 1] < 0.5) {
        data[i * 3 + 1] = 92;
        data[i * 3] = (((i * 37) % 97) / 97 - 0.5) * 330;
        data[i * 3 + 2] = (((i * 61) % 89) / 89 - 0.5) * 330;
      }
      data[i * 3] += delta * 3.2 * intensity;
    }
    arr.needsUpdate = true;
  });

  if (intensity <= 0) return null;
  return (
    <points ref={pointsRef} frustumCulled={false} raycast={() => null}>
      <bufferGeometry>
        <bufferAttribute attach="attributes-position" args={[positions, 3]} />
      </bufferGeometry>
      <pointsMaterial color="#bfeaff" size={quality === "low" ? 0.5 : 0.36} transparent opacity={0.28 + intensity * 0.35} sizeAttenuation depthWrite={false} />
    </points>
  );
}

/** Drifting overcast cloud decks, only while the storm is active. */
function Clouds({ intensity, quality, reduce }: { intensity: number; quality: RenderQuality; reduce: boolean }) {
  const group = useRef<THREE.Group>(null);
  const count = quality === "low" ? 8 : 16;
  const clouds = useMemo(
    () =>
      Array.from({ length: count }, (_, i) => {
        const a = (i / count) * Math.PI * 2;
        return {
          x: Math.cos(a) * (70 + (i % 4) * 28),
          z: Math.sin(a) * (70 + (i % 3) * 30),
          y: 62 + (i % 5) * 7,
          s: 20 + (i % 6) * 6,
        };
      }),
    [count],
  );
  useFrame((state) => {
    if (!group.current || reduce) return;
    group.current.rotation.y = state.clock.elapsedTime * 0.012;
  });
  if (intensity <= 0.02) return null;
  return (
    <group ref={group}>
      {clouds.map((c, i) => (
        <mesh key={i} position={[c.x, c.y, c.z]} scale={[c.s, c.s * 0.45, c.s * 0.8]}>
          <sphereGeometry args={[1, 10, 7]} />
          <meshStandardMaterial color="#7b8ba1" transparent opacity={0.16 + intensity * 0.22} roughness={1} depthWrite={false} />
        </mesh>
      ))}
    </group>
  );
}

/** Splash rings on wet surfaces during active rain. */
function Splashes({ intensity, reduce }: { intensity: number; reduce: boolean }) {
  const meshRef = useRef<THREE.InstancedMesh>(null);
  const dummy = useMemo(() => new THREE.Object3D(), []);
  const spots = useMemo(() => {
    let seed = 24680;
    const rand = () => {
      seed = (seed * 16807) % 2147483647;
      return seed / 2147483647;
    };
    return Array.from({ length: 26 }, () => ({ x: (rand() - 0.5) * 280, z: (rand() - 0.5) * 280, phase: rand() }));
  }, []);

  useLayoutEffect(() => {
    const mesh = meshRef.current;
    if (!mesh) return;
    spots.forEach((s, i) => {
      dummy.position.set(s.x, 0.6, s.z);
      dummy.scale.set(0.3, 0.02, 0.3);
      dummy.rotation.set(-Math.PI / 2, 0, 0);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
    });
    mesh.instanceMatrix.needsUpdate = true;
  }, [spots, dummy]);

  useFrame((state) => {
    const mesh = meshRef.current;
    if (!mesh || reduce) return;
    const t = state.clock.elapsedTime;
    spots.forEach((s, i) => {
      const p = (t * 0.9 + s.phase) % 1;
      dummy.position.set(s.x, 0.6 + p * 0.05, s.z);
      const scale = 0.25 + p * 1.1;
      dummy.scale.set(scale, 0.02, scale);
      dummy.rotation.set(-Math.PI / 2, 0, 0);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
    });
    mesh.instanceMatrix.needsUpdate = true;
  });

  if (intensity <= 0.05) return null;
  return (
    <instancedMesh ref={meshRef} args={[undefined, undefined, spots.length]} frustumCulled={false} raycast={() => null}>
      <ringGeometry args={[0.6, 0.9, 12]} />
      <meshBasicMaterial color="#cfefff" transparent opacity={0.22 * intensity} depthWrite={false} />
    </instancedMesh>
  );
}

function SelectionHighlight({ geo, selection }: { geo: CityGeometry; selection: ObjectSelection | null }) {
  if (!selection) return null;
  if (selection.kind === "building") {
    const b = geo.buildings[selection.index];
    if (!b) return null;
    return (
      <group>
        <mesh position={[b.x, b.baseY + b.h / 2, b.z]} scale={[b.w * 1.09, b.h * 1.05 + 0.3, b.d * 1.09]}>
          <boxGeometry args={[1, 1, 1]} />
          <meshBasicMaterial color="#67e8f9" wireframe transparent opacity={0.95} depthTest={false} />
        </mesh>
        <mesh position={[b.x, b.baseY + 0.1, b.z]} rotation={[-Math.PI / 2, 0, 0]}>
          <ringGeometry args={[Math.max(b.w, b.d) * 0.95, Math.max(b.w, b.d) * 1.12, 32]} />
          <meshBasicMaterial color="#22d3ee" transparent opacity={0.7} depthWrite={false} />
        </mesh>
        <mesh position={[b.x, b.baseY + b.h + 6, b.z]}>
          <cylinderGeometry args={[0.1, 0.1, 12, 6]} />
          <meshBasicMaterial color="#67e8f9" transparent opacity={0.55} />
        </mesh>
      </group>
    );
  }
  const seg = geo.roadItems[selection.index];
  if (!seg) return null;
  return (
    <mesh position={[seg.x, seg.y + 0.18, seg.z]} scale={[seg.sx * 1.02, 0.4, seg.sz * 1.6]}>
      <boxGeometry args={[1, 1, 1]} />
      <meshBasicMaterial color="#67e8f9" wireframe transparent opacity={0.95} depthTest={false} />
    </mesh>
  );
}

type ControlsLike = { target: THREE.Vector3; update: () => unknown };
type Pose = { pos: THREE.Vector3; target: THREE.Vector3 };
interface Anim {
  from: Pose;
  to: Pose;
  start: number | null;
  duration: number;
  intro: boolean;
}

const easeInOutCubic = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

function toPose(p: CameraPose): Pose {
  return { pos: new THREE.Vector3(p.px, p.py, p.pz), target: new THREE.Vector3(p.tx, p.ty, p.tz) };
}

function CameraRig({
  command,
  introActive,
  freeOrbit,
  reduce,
  onIntroEnd,
  syncId,
}: {
  command: { type: CameraCommand; nonce: number };
  introActive: boolean;
  freeOrbit: boolean;
  reduce: boolean;
  onIntroEnd: () => void;
  syncId?: string;
}) {
  const camera = useThree((s) => s.camera);
  const controls = useThree((s) => s.controls) as unknown as ControlsLike | null;
  const anim = useRef<Anim | null>(null);
  const lastNonce = useRef(command.nonce);
  const introEndRef = useRef(onIntroEnd);
  const dirty = useRef(false);
  const remoteVersion = useRef(-1);

  useEffect(() => {
    introEndRef.current = onIntroEnd;
  }, [onIntroEnd]);
  const dur = (seconds: number) => (reduce ? 0.001 : seconds);

  const currentPose = (): Pose => ({
    pos: camera.position.clone(),
    target: controls ? controls.target.clone() : new THREE.Vector3(),
  });

  // Start synced scenes from the shared pose rather than the cinematic intro.
  useEffect(() => {
    if (!syncId) return;
    const pose = toPose(cameraBus.version > 0 ? cameraBus.pose : DEFAULT_POSE);
    camera.position.copy(pose.pos);
    if (controls) {
      controls.target.copy(pose.target);
      controls.update();
    }
    remoteVersion.current = cameraBus.version;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!introActive) return;
    const start = { pos: new THREE.Vector3(430, 340, 430), target: new THREE.Vector3(0, 0, 0) };
    camera.position.copy(start.pos);
    if (controls) controls.target.copy(start.target);
    anim.current = {
      from: start,
      to: { pos: CAMERA_TARGETS.iso.pos.clone(), target: CAMERA_TARGETS.iso.target.clone() },
      start: null,
      duration: dur(4.2),
      intro: true,
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (introActive) return;
    if (anim.current?.intro) {
      anim.current = null;
      camera.position.copy(CAMERA_TARGETS.iso.pos);
      if (controls) {
        controls.target.copy(CAMERA_TARGETS.iso.target);
        controls.update();
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [introActive]);

  useEffect(() => {
    if (command.nonce === lastNonce.current) return;
    lastNonce.current = command.nonce;
    const from = currentPose();
    let to: Pose | null = null;
    switch (command.type) {
      case "isometric":
      case "reset":
        to = { pos: CAMERA_TARGETS.iso.pos.clone(), target: CAMERA_TARGETS.iso.target.clone() };
        break;
      case "top":
        to = { pos: CAMERA_TARGETS.top.pos.clone(), target: CAMERA_TARGETS.top.target.clone() };
        break;
      case "street":
        to = { pos: CAMERA_TARGETS.street.pos.clone(), target: CAMERA_TARGETS.street.target.clone() };
        break;
      case "zoomIn":
      case "zoomOut": {
        const factor = command.type === "zoomIn" ? 0.7 : 1.4;
        const dir = from.pos.clone().sub(from.target).multiplyScalar(factor);
        to = { pos: from.target.clone().add(dir), target: from.target.clone() };
        break;
      }
      case "free":
        return;
    }
    if (to) anim.current = { from, to, start: null, duration: dur(0.9), intro: false };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [command.nonce]);

  useFrame((state) => {
    // Apply remote pose from the paired comparison canvas.
    if (syncId && cameraBus.version !== remoteVersion.current) {
      remoteVersion.current = cameraBus.version;
      if (cameraBus.source !== syncId) {
        const pose = toPose(cameraBus.pose);
        camera.position.copy(pose.pos);
        if (controls) {
          controls.target.copy(pose.target);
          controls.update();
        }
        anim.current = null;
        return;
      }
    }

    const a = anim.current;
    if (a) {
      if (a.start === null) a.start = state.clock.elapsedTime;
      const p = a.duration <= 0.001 ? 1 : Math.min(1, (state.clock.elapsedTime - a.start) / a.duration);
      const e = easeInOutCubic(p);
      camera.position.lerpVectors(a.from.pos, a.to.pos, e);
      if (controls) {
        controls.target.lerpVectors(a.from.target, a.to.target, e);
        controls.update();
      }
      if (p >= 1) {
        anim.current = null;
        if (a.intro) introEndRef.current();
      }
      if (syncId) {
        cameraBus.publish(syncId, { px: camera.position.x, py: camera.position.y, pz: camera.position.z, tx: controls?.target.x ?? 0, ty: controls?.target.y ?? 0, tz: controls?.target.z ?? 0 });
        remoteVersion.current = cameraBus.version;
      }
      return;
    }

    if (syncId && dirty.current) {
      dirty.current = false;
      cameraBus.publish(syncId, { px: camera.position.x, py: camera.position.y, pz: camera.position.z, tx: controls?.target.x ?? 0, ty: controls?.target.y ?? 0, tz: controls?.target.z ?? 0 });
      remoteVersion.current = cameraBus.version;
    }
  });

  return (
    <OrbitControls
      makeDefault
      enableDamping
      dampingFactor={0.08}
      minDistance={14}
      maxDistance={620}
      maxPolarAngle={Math.PI * 0.492}
      autoRotate={freeOrbit && !reduce}
      autoRotateSpeed={0.55}
      onChange={() => {
        dirty.current = true;
      }}
    />
  );
}

export interface CitySceneProps {
  city: CityModel;
  geo: CityGeometry;
  result: SimulationResult;
  baseline?: SimulationResult | null;
  split?: number | null;
  step: number;
  layers: LayerState;
  selection: ObjectSelection | null;
  cameraCommand: { type: CameraCommand; nonce: number };
  introActive: boolean;
  freeOrbit: boolean;
  reduceMotion: boolean;
  quality: RenderQuality;
  night: boolean;
  weather: WeatherState;
  onIntroEnd: () => void;
  onPickBuilding: (globalIndex: number) => void;
  onPickRoad: (index: number) => void;
  syncId?: string;
  /** Optional real geographic dataset; when present it replaces the procedural city. */
  geographic?: GeographicDataset;
}

export function CityScene(props: CitySceneProps) {
  const {
    city,
    geo,
    result,
    baseline,
    split,
    step,
    layers,
    selection,
    cameraCommand,
    introActive,
    freeOrbit,
    reduceMotion,
    quality,
    night,
    weather,
    syncId,
    geographic,
  } = props;
  const shadows = quality !== "low";
  const geographicMeshes = useMemo(
    () => (geographic ? buildGeographicMeshes(geographic) : null),
    [geographic],
  );
  const ripple = useRippleTexture();
  const safeStep = Math.min(Math.max(0, step), result.steps.length - 1);
  const zoneVuln = useMemo(
    () =>
      layers.vulnerability
        ? result.steps[safeStep].zoneDepthM.map((d, i) => vulnerabilityClass(d, city.zones[i].buildingDensity))
        : null,
    [layers.vulnerability, result, safeStep, city],
  );
  const splitX = split === null || split === undefined ? null : -WORLD_HALF + split * WORLD_HALF * 2;
  const clipBefore = useMemo(
    () => (splitX === null ? null : [new THREE.Plane(new THREE.Vector3(-1, 0, 0), splitX)]),
    [splitX],
  );
  const clipAfter = useMemo(
    () => (splitX === null ? null : [new THREE.Plane(new THREE.Vector3(1, 0, 0), -splitX)]),
    [splitX],
  );
  const divider = useMemo<InstanceItem[]>(
    () => (splitX === null ? [] : [{ x: splitX, y: 6, z: 0, sx: 0.4, sy: 12, sz: WORLD_HALF * 2 + 20, color: "#67e8f9" }]),
    [splitX],
  );

  const selectedZone = selection?.zoneIndex ?? null;
  // A selection can outlive a city switch or a scenario load; never index geometry with an
  // out-of-range zone index (it would render `undefined` positions and throw).
  const selectedZoneInRange =
    selectedZone !== null && selectedZone >= 0 && selectedZone < geo.zoneCenters.length && selectedZone < city.zones.length;
  // `weather.rain` is normalised against the slider maximum, so visual intensity keeps
  // changing across the whole range instead of saturating at 100 mm/h.
  const rainStrength = weather.raining ? 0.15 + 0.85 * weather.rain : 0;
  const wet = rainStrength > 0.05;

  return (
    <>
      <Sky
        distance={4500}
        sunPosition={night ? [-120, -8, 80] : [170, 90, -110]}
        turbidity={night ? 12 : wet ? 9 : 5}
        rayleigh={night ? 0.6 : wet ? 2.4 : 1.1}
        mieCoefficient={wet ? 0.02 : 0.005}
        mieDirectionalG={0.85}
      />
      <fog attach="fog" args={[night ? "#070f1c" : wet ? "#5d7186" : "#9db7cf", 380, 1150]} />
      <hemisphereLight args={[night ? "#334c77" : wet ? "#b7c9d9" : "#dcecff", "#0b1a2c", night ? 0.45 : 0.9]} />
      <ambientLight intensity={night ? 0.28 : wet ? 0.5 : 0.34} />
      <directionalLight
        position={night ? [-140, 120, 90] : [190, 260, 140]}
        intensity={night ? 0.35 : wet ? 1.05 : 2.1}
        color={night ? "#9fb6e0" : wet ? "#dfe8f2" : "#fff4e2"}
        castShadow={shadows}
        shadow-mapSize={[quality === "high" ? 2048 : 1024, quality === "high" ? 2048 : 1024]}
        shadow-camera-left={-230}
        shadow-camera-right={230}
        shadow-camera-top={230}
        shadow-camera-bottom={-230}
        shadow-camera-near={10}
        shadow-camera-far={900}
        shadow-bias={-0.0005}
      />

      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.35, 0]} receiveShadow>
        <planeGeometry args={[1600, 1600]} />
        <meshStandardMaterial color={night ? "#071019" : "#2b3a42"} roughness={1} />
      </mesh>

      <Terrain geo={geo} elevationLayer={layers.elevation} night={night} />

      {geographicMeshes ? (
        <group>
          <primitive object={geographicMeshes.terrain} />
          <primitive object={geographicMeshes.water} />
          <primitive object={geographicMeshes.roads} />
          <primitive object={geographicMeshes.buildings} />
        </group>
      ) : (
        <>
          <Buildings geo={geo} city={city} zoneVuln={zoneVuln} onPick={props.onPickBuilding} shadows={shadows} night={night} />
          <Roads geo={geo} city={city} result={result} step={safeStep} layers={layers} onPick={props.onPickRoad} wet={wet} />
          <Furniture geo={geo} night={night} wet={wet} shadows={shadows} />
          <Trees geo={geo} quality={quality} night={night} />
          <Ponds geo={geo} night={night} />
        </>
      )}

      {clipBefore && baseline ? (
        <WaterLayer geo={geo} result={baseline} step={Math.min(safeStep, baseline.steps.length - 1)} baseline={baseline} clip={clipBefore} show={layers.waterDepth} ripple={ripple} />
      ) : null}
      <WaterLayer geo={geo} result={result} step={safeStep} baseline={null} clip={clipAfter} show={layers.waterDepth} ripple={ripple} />
      {layers.floodRisk && <RiskOverlay geo={geo} result={result} step={safeStep} baseline={clipBefore ? baseline ?? null : null} clip={clipAfter} />}
      {clipBefore && baseline && layers.floodRisk ? (
        <RiskOverlay geo={geo} result={baseline} step={Math.min(safeStep, baseline.steps.length - 1)} baseline={null} clip={clipBefore} />
      ) : null}
      {clipBefore && <Instanced items={divider} color="#67e8f9" emissive="#22d3ee" transparent opacity={0.9} />}

      {layers.drainage && <DrainageNetwork geo={geo} city={city} result={result} />}
      {layers.interventions && <Interventions geo={geo} result={result} />}
      <Vehicles geo={geo} reduce={reduceMotion} quality={quality} />
      <SelectionHighlight geo={geo} selection={selection} />

      <Clouds intensity={rainStrength} quality={quality} reduce={reduceMotion} />
      <Rain intensity={rainStrength} quality={quality} reduce={reduceMotion} />
      <Splashes intensity={rainStrength} reduce={reduceMotion} />

      {selection && selectedZoneInRange ? (
        <Html
          position={[geo.zoneCenters[selectedZone].x, geo.zoneCenters[selectedZone].y + 26, geo.zoneCenters[selectedZone].z]}
          center
          style={{ pointerEvents: "none" }}
          zIndexRange={[20, 0]}
        >
          <div className="rounded-lg border border-cyan-300/40 bg-[#06111f]/90 px-2.5 py-1.5 text-[11px] text-cyan-100 shadow-xl">
            <span className="font-semibold">{city.zones[selectedZone].id}</span>
            <span className="ml-1.5 text-slate-300">{city.zones[selectedZone].locality}</span>
          </div>
        </Html>
      ) : null}

      <CameraRig
        command={cameraCommand}
        introActive={introActive}
        freeOrbit={freeOrbit}
        reduce={reduceMotion}
        onIntroEnd={props.onIntroEnd}
        syncId={syncId}
      />
    </>
  );
}
