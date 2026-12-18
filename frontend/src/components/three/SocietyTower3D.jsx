import React, { useState, useMemo, Suspense, Component, useRef, useEffect } from "react";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { OrbitControls, Html } from "@react-three/drei";
import * as THREE from "three";
import { useTheme } from "../../context/ThemeContext.jsx";
import FallbackWingMap from "./FallbackWingMap.jsx";
import {
  Layers,
  Box,
  RotateCcw,
  Compass,
  Eye,
  Filter,
  CheckCircle2,
  Clock,
  AlertTriangle,
  Building,
  Sparkles,
  ShieldAlert,
  Waves,
  Sun,
  Flame,
  ChevronDown,
  SlidersHorizontal,
} from "lucide-react";

// Error Boundary for WebGL/Canvas failure
class ThreeErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError() {
    return { hasError: true };
  }

  componentDidCatch(error, errorInfo) {
    console.warn("[ThreeJS] WebGL error caught — falling back to 2D isometric map:", error, errorInfo);
  }

  render() {
    if (this.state.hasError) {
      return (
        <FallbackWingMap
          flats={this.props.flats}
          onSelectFlat={this.props.onSelectFlat}
          selectedFlat={this.props.selectedFlat}
        />
      );
    }
    return this.props.children;
  }
}

// Default High-Rise Demo Flats (includes multi-floor, 6-flats per floor, refuge floors, and penthouse)
const HIGH_RISE_SAMPLE_FLATS = [
  // Wing A - Floor 1 (6 flats per floor)
  { id: 101, wing: "A", number: "101", floor: 1, bhk: "2BHK", status: "PAID", owner: "Rajesh Kulkarni", amount: "₹7,590", area_sqft: 1200, occupancy_type: "OWNER_OCCUPIED" },
  { id: 102, wing: "A", number: "102", floor: 1, bhk: "2BHK", status: "PENDING", owner: "Vikram Singh", amount: "₹7,590", area_sqft: 1200, occupancy_type: "OWNER_OCCUPIED" },
  { id: 103, wing: "A", number: "103", floor: 1, bhk: "3BHK", status: "PAID", owner: "Priya Deshmukh", amount: "₹9,488", area_sqft: 1500, occupancy_type: "OWNER_OCCUPIED" },
  { id: 104, wing: "A", number: "104", floor: 1, bhk: "3BHK", status: "OVERDUE", owner: "Anita Rao", amount: "₹9,488", area_sqft: 1500, occupancy_type: "VACANT" },
  { id: 105, wing: "A", number: "105", floor: 1, bhk: "1BHK", status: "PAID", owner: "Sneha Nair", amount: "₹5,800", area_sqft: 900, occupancy_type: "OWNER_OCCUPIED" },
  { id: 106, wing: "A", number: "106", floor: 1, bhk: "1BHK", status: "PAID", owner: "Amitabh Joshi", amount: "₹5,800", area_sqft: 900, occupancy_type: "TENANT_OCCUPIED" },

  // Wing A - Floor 7 (Statutory Fire Refuge Floor)
  { id: 701, wing: "A", number: "701", floor: 7, bhk: "2BHK", status: "PAID", owner: "Deepak Verma", amount: "₹7,800", area_sqft: 1200, occupancy_type: "OWNER_OCCUPIED" },
  { id: 702, wing: "A", number: "702", floor: 7, bhk: "2BHK", status: "PENDING", owner: "Sanjay Joshi", amount: "₹7,800", area_sqft: 1200, occupancy_type: "OWNER_OCCUPIED" },
  { id: 703, wing: "A", number: "703", floor: 7, bhk: "3BHK", status: "PAID", owner: "Meera Patel", amount: "₹9,800", area_sqft: 1500, occupancy_type: "OWNER_OCCUPIED" },
  { id: 704, wing: "A", number: "704", floor: 7, bhk: "3BHK", status: "PAID", owner: "Arun Prasad", amount: "₹9,800", area_sqft: 1500, occupancy_type: "OWNER_OCCUPIED" },

  // Wing A - Floor 14 (Statutory Fire Refuge Floor 2)
  { id: 1401, wing: "A", number: "1401", floor: 14, bhk: "3BHK", status: "PAID", owner: "Rohan Kulkarni", amount: "₹10,500", area_sqft: 1600, occupancy_type: "OWNER_OCCUPIED" },
  { id: 1402, wing: "A", number: "1402", floor: 14, bhk: "3BHK", status: "OVERDUE", owner: "Karan Mehta", amount: "₹10,500", area_sqft: 1600, occupancy_type: "OWNER_OCCUPIED" },
  { id: 1403, wing: "A", number: "1403", floor: 14, bhk: "4BHK", status: "PAID", owner: "Sunita Roy", amount: "₹13,200", area_sqft: 2000, occupancy_type: "OWNER_OCCUPIED" },

  // Wing A - Floor 21 (Statutory Fire Refuge Floor 3)
  { id: 2101, wing: "A", number: "2101", floor: 21, bhk: "3BHK", status: "PAID", owner: "Nitin Gadkari", amount: "₹11,000", area_sqft: 1650, occupancy_type: "OWNER_OCCUPIED" },
  { id: 2102, wing: "A", number: "2102", floor: 21, bhk: "3BHK", status: "PENDING", owner: "Pooja Hegde", amount: "₹11,000", area_sqft: 1650, occupancy_type: "OWNER_OCCUPIED" },
  { id: 2103, wing: "A", number: "2103", floor: 21, bhk: "4BHK", status: "PAID", owner: "Gaurav Kapur", amount: "₹14,500", area_sqft: 2100, occupancy_type: "OWNER_OCCUPIED" },

  // Wing A - Floor 30 (Penthouse High Rise)
  { id: 3001, wing: "A", number: "3001", floor: 30, bhk: "4BHK Penthouse", status: "PAID", owner: "Vikas Oberoi", amount: "₹18,500", area_sqft: 2800, occupancy_type: "OWNER_OCCUPIED" },
  { id: 3002, wing: "A", number: "3002", floor: 30, bhk: "4BHK Penthouse", status: "PAID", owner: "Ananya Singhania", amount: "₹18,500", area_sqft: 2800, occupancy_type: "OWNER_OCCUPIED" },

  // Wing B - Representative Multi-tier Floors
  { id: 201, wing: "B", number: "101", floor: 1, bhk: "2BHK", status: "PAID", owner: "Vivek Roy", amount: "₹7,590", area_sqft: 1200, occupancy_type: "OWNER_OCCUPIED" },
  { id: 202, wing: "B", number: "102", floor: 1, bhk: "2BHK", status: "OVERDUE", owner: "Alok Gupta", amount: "₹7,590", area_sqft: 1200, occupancy_type: "OWNER_OCCUPIED" },
  { id: 203, wing: "B", number: "701", floor: 7, bhk: "2BHK", status: "PAID", owner: "Divya Sharma", amount: "₹8,000", area_sqft: 1200, occupancy_type: "OWNER_OCCUPIED" },
  { id: 204, wing: "B", number: "1401", floor: 14, bhk: "3BHK", status: "PENDING", owner: "Rakesh Jha", amount: "₹10,500", area_sqft: 1600, occupancy_type: "OWNER_OCCUPIED" },
  { id: 205, wing: "B", number: "2101", floor: 21, bhk: "3BHK", status: "PAID", owner: "Harsh Goenka", amount: "₹11,000", area_sqft: 1650, occupancy_type: "OWNER_OCCUPIED" },
  { id: 206, wing: "B", number: "3001", floor: 30, bhk: "Penthouse", status: "PAID", owner: "Cyrus Mistry", amount: "₹19,000", area_sqft: 2900, occupancy_type: "OWNER_OCCUPIED" },
];

function getFlatStatusColor(flat) {
  if (flat.occupancy_type === "VACANT") return "#64748B"; // Vacant Slate
  if (flat.status === "PAID") return "#14B8A6"; // Veridian Teal
  if (flat.status === "OVERDUE") return "#E11D48"; // Crimson Rose
  return "#F59E0B"; // Pending Amber
}

// Indian Building Code NBC 2016: Refuge areas mandated at 24m (Fl 7/8), and then every 15m (every 7 floors)
export function isRefugeFloor(floorNum, totalFloors) {
  const f = Number(floorNum);
  if (f <= 2 || f >= totalFloors) return false;
  return f % 7 === 0;
}

function FlatUnit({
  flat,
  isSelected,
  onSelect,
  onHover,
  isHovered,
  isDimmed,
  showLabel,
}) {
  const groupRef = useRef();
  const baseColor = useMemo(() => getFlatStatusColor(flat), [flat.status, flat.occupancy_type]);

  useFrame((_, delta) => {
    if (!groupRef.current) return;
    const targetScale = isSelected ? 1.07 : isHovered ? 1.04 : 1.0;
    groupRef.current.scale.lerp(new THREE.Vector3(targetScale, targetScale, targetScale), Math.min(1, delta * 12));

    const targetY = isSelected || isHovered ? 0.08 : 0;
    groupRef.current.position.y = THREE.MathUtils.lerp(groupRef.current.position.y, targetY, Math.min(1, delta * 12));
  });

  const opacity = isDimmed ? 0.15 : isHovered || isSelected ? 0.98 : 0.85;
  const emissiveIntensity = isDimmed ? 0.04 : isSelected ? 0.8 : isHovered ? 0.5 : 0.2;

  return (
    <group position={flat.position}>
      <group ref={groupRef}>
        <mesh
          onClick={(e) => {
            e.stopPropagation();
            onSelect(flat);
          }}
          onPointerOver={(e) => {
            e.stopPropagation();
            document.body.style.cursor = "pointer";
            onHover(flat);
          }}
          onPointerOut={(e) => {
            e.stopPropagation();
            document.body.style.cursor = "default";
            onHover(null);
          }}
        >
          <boxGeometry args={[flat.dimensions?.[0] || 1.35, 0.75, flat.dimensions?.[2] || 1.1]} />
          <meshStandardMaterial
            color={baseColor}
            emissive={baseColor}
            emissiveIntensity={emissiveIntensity}
            roughness={0.25}
            metalness={0.15}
            transparent
            opacity={opacity}
          />
        </mesh>

        {/* Selected Flat Pulsing Wireframe Halo */}
        {isSelected && (
          <mesh>
            <boxGeometry args={[(flat.dimensions?.[0] || 1.35) + 0.08, 0.82, (flat.dimensions?.[2] || 1.1) + 0.08]} />
            <meshBasicMaterial color="#F59E0B" wireframe transparent opacity={0.9} />
          </mesh>
        )}

        {/* Smart High-DPI Unit Number Label Badge (LOD Optimized) */}
        {(showLabel || isHovered || isSelected) && (
          <Html
            center
            position={[0, 0, (flat.dimensions?.[2] || 1.1) / 2 + 0.05]}
            distanceFactor={18}
            className="pointer-events-none select-none transition-transform duration-200"
          >
            <div
              className={`px-1.5 py-0.5 rounded-md text-[9px] font-mono font-bold tracking-tight shadow-lg border backdrop-blur-md flex items-center gap-1 whitespace-nowrap transition-all ${
                isSelected
                  ? "bg-[#F59E0B] text-[#0B0F17] border-white ring-2 ring-[#F59E0B]/50 font-black scale-110"
                  : isHovered
                  ? "bg-slate-950/90 text-white border-amber-400 scale-105"
                  : "bg-slate-950/75 text-slate-100 border-white/20"
              }`}
            >
              <span className="w-1.5 h-1.5 rounded-full shrink-0" style={{ backgroundColor: baseColor }} />
              <span>{flat.number}</span>
            </div>
          </Html>
        )}
      </group>
    </group>
  );
}

// Cantilevered Fire Refuge Area (NBC Mandated)
function RefugeBalcony({ position, width, wingCode, floorNum, onSelectRefuge }) {
  const [hovered, setHovered] = useState(false);

  return (
    <group position={position}>
      {/* Cantilevered Open Terrace Platform */}
      <mesh
        onClick={(e) => {
          e.stopPropagation();
          onSelectRefuge({ floor: floorNum, wing: wingCode });
        }}
        onPointerOver={(e) => {
          e.stopPropagation();
          document.body.style.cursor = "pointer";
          setHovered(true);
        }}
        onPointerOut={(e) => {
          e.stopPropagation();
          document.body.style.cursor = "default";
          setHovered(false);
        }}
      >
        <boxGeometry args={[width + 1.2, 0.12, 1.2]} />
        <meshStandardMaterial
          color="#EA580C"
          emissive="#EA580C"
          emissiveIntensity={hovered ? 0.6 : 0.25}
          roughness={0.4}
          metalness={0.2}
        />
      </mesh>

      {/* Safety Railing / Mesh Barrier */}
      <mesh position={[0, 0.25, 0.55]}>
        <boxGeometry args={[width + 1.15, 0.4, 0.04]} />
        <meshStandardMaterial color="#F97316" wireframe transparent opacity={0.7} />
      </mesh>

      {/* Flashing Refuge Beacon */}
      <mesh position={[0, 0.45, 0]}>
        <sphereGeometry args={[0.08, 12, 12]} />
        <meshBasicMaterial color="#FFEDD5" />
      </mesh>

      {/* Refuge Floor Badge */}
      <Html center position={[0, 0.6, 0.6]} distanceFactor={16}>
        <div
          onClick={() => onSelectRefuge({ floor: floorNum, wing: wingCode })}
          className="px-2 py-0.5 rounded-md bg-orange-950/90 border border-orange-500/60 text-orange-400 text-[9px] font-mono font-bold shadow-lg flex items-center gap-1 cursor-pointer hover:scale-105 transition"
        >
          <Flame className="w-2.5 h-2.5 text-orange-400 shrink-0" />
          <span>REFUGE FL-{floorNum}</span>
        </div>
      </Html>
    </group>
  );
}

// Rooftop Skydeck & Terrace Amenities
function RooftopSkydeck({ position, width, depth, wingCode, onSelectAmenity }) {
  const [hovered, setHovered] = useState(false);

  return (
    <group position={position}>
      {/* Skydeck Platform */}
      <mesh
        onClick={(e) => {
          e.stopPropagation();
          onSelectAmenity({ name: `Skydeck & Rooftop Solar (Wing ${wingCode})`, type: "SKYDECK" });
        }}
        onPointerOver={() => setHovered(true)}
        onPointerOut={() => setHovered(false)}
      >
        <boxGeometry args={[width + 0.6, 0.15, depth + 0.6]} />
        <meshStandardMaterial
          color="#1E293B"
          emissive="#38BDF8"
          emissiveIntensity={hovered ? 0.4 : 0.1}
          metalness={0.6}
          roughness={0.3}
        />
      </mesh>

      {/* Rooftop Solar Panels Grid */}
      <mesh position={[-width * 0.22, 0.15, 0]} rotation={[-0.15, 0, 0]}>
        <boxGeometry args={[width * 0.45, 0.04, depth * 0.6]} />
        <meshStandardMaterial color="#1E3A8A" metalness={0.9} roughness={0.1} />
      </mesh>

      {/* Pergola / Sky Lounge Pavilion */}
      <mesh position={[width * 0.22, 0.35, 0]}>
        <boxGeometry args={[width * 0.4, 0.6, depth * 0.6]} />
        <meshStandardMaterial color="#14B8A6" transparent opacity={0.4} wireframe />
      </mesh>

      <Html center position={[0, 0.9, 0]} distanceFactor={15}>
        <div
          onClick={() => onSelectAmenity({ name: `Skydeck & Solar Array (Wing ${wingCode})`, type: "SKYDECK" })}
          className="px-2 py-0.5 rounded-md bg-slate-950/90 border border-sky-400/50 text-sky-300 text-[9px] font-mono font-bold shadow-xl flex items-center gap-1 cursor-pointer hover:scale-105 transition"
        >
          <Sun className="w-2.5 h-2.5 text-amber-400" />
          <span>Skydeck & Solar</span>
        </div>
      </Html>
    </group>
  );
}

function SocietyScene({
  flats,
  wingsList,
  wingMetadata,
  maxFloor,
  selectedFlat,
  onSelectFlat,
  hoveredFlat,
  setHoveredFlat,
  statusFilter,
  selectedTier,
  focusedFloor,
  onSelectRefuge,
  onSelectAmenity,
  isDark,
  cameraPreset,
}) {
  const { camera } = useThree();
  const controlsRef = useRef();

  // Dynamic Camera Framing for Skyscraper & Floor Focus
  useEffect(() => {
    if (!controlsRef.current) return;

    if (focusedFloor) {
      // Focus on specific floorplate
      const targetY = 0.6 + (focusedFloor - 1) * 1.15;
      camera.position.set(0, targetY + 3.5, 12);
      controlsRef.current.target.set(0, targetY, 0);
    } else if (cameraPreset === "FRONT") {
      camera.position.set(0, Math.max(5, maxFloor * 0.6), Math.max(16, wingsList.length * 7));
      controlsRef.current.target.set(0, (maxFloor * 1.15) / 2, 0);
    } else if (cameraPreset === "TOP") {
      camera.position.set(0, Math.max(20, maxFloor * 2.2), 0.01);
      controlsRef.current.target.set(0, 0, 0);
    } else {
      // High-Rise Isometric
      const dist = Math.max(14, wingsList.length * 7.5);
      const camY = Math.max(8, maxFloor * 0.85);
      camera.position.set(dist * 0.55, camY, dist * 0.9);
      controlsRef.current.target.set(0, (maxFloor * 1.15) / 2.2, 0);
    }
    controlsRef.current.update();
  }, [cameraPreset, focusedFloor, maxFloor, wingsList.length, camera]);

  const groundColor = isDark ? "#0F1622" : "#E2E8F0";
  const gridPrimary = isDark ? "#243044" : "#94A3B8";
  const gridSecondary = isDark ? "#131A26" : "#CBD5E1";
  const slabColor = isDark ? "#1A2332" : "#CBD5E1";
  const coreColor = isDark ? "#101622" : "#E2E8F0";

  const totalWings = wingsList.length;
  const groundWidth = Math.max(18, totalWings * 8.5 + 4);
  const groundDepth = 14;

  return (
    <>
      <ambientLight intensity={isDark ? 0.75 : 0.9} />
      <directionalLight position={[15, 25, 20]} intensity={isDark ? 1.4 : 1.6} castShadow />
      <directionalLight position={[-12, 18, -12]} intensity={isDark ? 0.5 : 0.7} />
      <pointLight position={[0, -2, 0]} intensity={0.3} />

      {/* Ground Podium & Common Area */}
      <mesh position={[0, -0.15, 0]} receiveShadow>
        <boxGeometry args={[groundWidth, 0.25, groundDepth]} />
        <meshStandardMaterial color={groundColor} roughness={0.85} metalness={0.15} />
      </mesh>

      {/* CAD/BIM Grid */}
      <gridHelper
        args={[groundWidth, Math.round(groundWidth / 1.5), gridPrimary, gridSecondary]}
        position={[0, -0.02, 0]}
      />

      {/* Central Landscaped Podium Amenities: Swimming Pool, Clubhouse & EV Charging */}
      <group position={[0, 0.05, 0]}>
        {/* Lawn Area */}
        <mesh position={[0, 0.02, 0]}>
          <boxGeometry args={[3.6, 0.05, 4.8]} />
          <meshStandardMaterial color={isDark ? "#064E3B" : "#10B981"} roughness={0.9} metalness={0.1} />
        </mesh>

        {/* Swimming Pool with Water Shimmer */}
        <mesh
          position={[0, 0.03, 1.4]}
          onClick={() => onSelectAmenity({ name: "Olympic Swimming Pool & Kids Splash", type: "POOL" })}
        >
          <boxGeometry args={[2.4, 0.06, 1.3]} />
          <meshStandardMaterial color="#0284C7" roughness={0.05} metalness={0.8} />
        </mesh>

        {/* Multi-tier Clubhouse Pavilion */}
        <mesh
          position={[0, 0.45, -1.2]}
          onClick={() => onSelectAmenity({ name: "Grand Clubhouse & Indoor Badminton", type: "CLUBHOUSE" })}
        >
          <boxGeometry args={[2.2, 0.85, 1.8]} />
          <meshStandardMaterial
            color={isDark ? "#0D9488" : "#14B8A6"}
            emissive="#14B8A6"
            emissiveIntensity={0.25}
            transparent
            opacity={0.8}
            roughness={0.1}
          />
        </mesh>

        <Html center position={[0, 1.05, -1.2]} distanceFactor={15}>
          <div
            onClick={() => onSelectAmenity({ name: "Grand Clubhouse & Amenities", type: "CLUBHOUSE" })}
            className="px-2 py-0.5 rounded-md bg-slate-950/85 border border-teal-500/40 text-teal-400 text-[9px] font-mono font-bold shadow-md whitespace-nowrap cursor-pointer hover:scale-105 transition"
          >
            Clubhouse & Pool
          </div>
        </Html>
      </group>

      {/* High-Rise Wings: Structural Slabs, Cores, Refuge Balconies, Skydecks */}
      {wingsList.map((wCode, idx) => {
        const meta = wingMetadata[wCode] || { centerX: 0, maxFloor: 30, wingWidth: 4.8, wingDepth: 4.4 };
        const towerHeight = meta.maxFloor * 1.15;
        const towerCenterY = 0.6 + (towerHeight - 1.15) / 2;
        const roofY = 0.6 + (meta.maxFloor - 1) * 1.15 + 0.45;
        const wingThemeColor = idx % 2 === 0 ? "#F59E0B" : "#14B8A6";

        // Find statutory refuge floors for this wing
        const refugeFloors = Array.from({ length: meta.maxFloor }, (_, i) => i + 1).filter((f) =>
          isRefugeFloor(f, meta.maxFloor)
        );

        return (
          <group key={wCode} position={[meta.centerX, 0, 0]}>
            {/* Foundation Podium Pad */}
            <mesh position={[0, 0.05, 0]}>
              <boxGeometry args={[meta.wingWidth + 0.8, 0.1, meta.wingDepth + 0.8]} />
              <meshStandardMaterial color={slabColor} roughness={0.7} metalness={0.2} />
            </mesh>

            {/* Central Elevator & Stairwell Shaft Core (Full Skyscraper Height) */}
            <mesh position={[0, towerCenterY, 0]}>
              <boxGeometry args={[1.2, towerHeight, 1.2]} />
              <meshStandardMaterial color={coreColor} metalness={0.5} roughness={0.25} />
            </mesh>

            {/* Floor Slabs under each level */}
            {Array.from({ length: meta.maxFloor }).map((_, fIdx) => {
              const floorNum = fIdx + 1;
              const slabY = 0.6 + fIdx * 1.15 - 0.44;
              const isFloorFocused = focusedFloor === floorNum;
              const isRefuge = isRefugeFloor(floorNum, meta.maxFloor);

              return (
                <mesh key={fIdx} position={[0, slabY, 0]}>
                  <boxGeometry args={[meta.wingWidth + 0.35, 0.06, meta.wingDepth + 0.35]} />
                  <meshStandardMaterial
                    color={isFloorFocused ? "#F59E0B" : isRefuge ? "#EA580C" : slabColor}
                    emissive={isFloorFocused ? "#F59E0B" : isRefuge ? "#EA580C" : undefined}
                    emissiveIntensity={isFloorFocused ? 0.3 : isRefuge ? 0.15 : 0}
                    roughness={0.8}
                    metalness={0.15}
                  />
                </mesh>
              );
            })}

            {/* Statutory Fire Refuge Balconies (Cantilevered safety zones on Fl 7, 14, 21, 28) */}
            {refugeFloors.map((rFloor) => {
              const refugeY = 0.6 + (rFloor - 1) * 1.15;
              return (
                <RefugeBalcony
                  key={`refuge-${rFloor}`}
                  position={[0, refugeY, meta.wingDepth / 2 + 0.6]}
                  width={meta.wingWidth}
                  wingCode={wCode}
                  floorNum={rFloor}
                  onSelectRefuge={onSelectRefuge}
                />
              );
            })}

            {/* Rooftop Skydeck & Solar Array */}
            <RooftopSkydeck
              position={[0, roofY + 0.15, 0]}
              width={meta.wingWidth}
              depth={meta.wingDepth}
              wingCode={wCode}
              onSelectAmenity={onSelectAmenity}
            />

            {/* Floating High-Rise Wing Crest Header */}
            <Html center position={[0, roofY + 1.2, 0]} distanceFactor={14}>
              <div
                className="px-3 py-1.5 rounded-2xl bg-slate-950/90 backdrop-blur-md border shadow-2xl flex items-center gap-2 whitespace-nowrap"
                style={{ borderColor: `${wingThemeColor}80` }}
              >
                <span className="w-2.5 h-2.5 rounded-full animate-pulse" style={{ backgroundColor: wingThemeColor }} />
                <span className="text-xs font-black tracking-wider font-mono" style={{ color: wingThemeColor }}>
                  WING {wCode}
                </span>
                <span className="text-[10px] text-slate-300 font-mono font-semibold">
                  ({meta.maxFloor} Floors · {meta.unitsCount || 0} Flats)
                </span>
              </div>
            </Html>
          </group>
        );
      })}

      {/* High-Rise Flats with Multi-Bay Footprints (Zero Collision) */}
      {flats.map((flat) => {
        // Filter by Status
        const matchesStatus = statusFilter === "ALL" || flat.status === statusFilter;

        // Filter by High-Rise Tier
        let matchesTier = true;
        if (selectedTier === "LOW") matchesTier = flat.floor >= 1 && flat.floor <= 10;
        else if (selectedTier === "MID") matchesTier = flat.floor >= 11 && flat.floor <= 20;
        else if (selectedTier === "HIGH") matchesTier = flat.floor >= 21 && flat.floor <= 30;
        else if (selectedTier === "PENTHOUSE") matchesTier = flat.floor > 30 || flat.bhk?.includes("Penthouse");

        // Filter by Focused Floor
        let matchesFloor = true;
        if (focusedFloor) matchesFloor = flat.floor === focusedFloor;

        const isDimmed = !matchesStatus || !matchesTier || !matchesFloor;
        const showLabel = focusedFloor === flat.floor || selectedTier !== "ALL" || maxFloor <= 10;

        return (
          <FlatUnit
            key={flat.id}
            flat={flat}
            isSelected={selectedFlat?.id === flat.id}
            isHovered={hoveredFlat?.id === flat.id}
            isDimmed={isDimmed}
            showLabel={showLabel}
            onSelect={onSelectFlat}
            onHover={setHoveredFlat}
          />
        );
      })}

      <OrbitControls
        ref={controlsRef}
        enableZoom={true}
        enablePan={true}
        enableDamping={true}
        dampingFactor={0.05}
        maxPolarAngle={Math.PI / 2.05}
        minDistance={3}
        maxDistance={50}
        autoRotate={!hoveredFlat && !selectedFlat && !focusedFloor}
        autoRotateSpeed={0.4}
      />
    </>
  );
}

export function SocietyTower3D({ flats = HIGH_RISE_SAMPLE_FLATS, onSelectFlat, selectedFlat }) {
  const { isDark } = useTheme();
  const [use2D, setUse2D] = useState(false);
  const [hoveredFlat, setHoveredFlat] = useState(null);
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [selectedTier, setSelectedTier] = useState("ALL"); // 'ALL' | 'LOW' (1-10) | 'MID' (11-20) | 'HIGH' (21-30) | 'PENTHOUSE' (31+)
  const [focusedFloor, setFocusedFloor] = useState(null);
  const [cameraPreset, setCameraPreset] = useState("ISO");
  const [activeAmenityModal, setActiveAmenityModal] = useState(null);

  // Dynamic High-Rise Layout Engine: Handles 30+ floors and 6-8 flats per floor
  const { formattedFlats, wingsList, wingMetadata, maxFloor, stats, allFloors } = useMemo(() => {
    const rawList = flats && flats.length > 0 ? flats : HIGH_RISE_SAMPLE_FLATS;
    const wings = Array.from(new Set(rawList.map((f) => f.wing || "A"))).sort();

    // Group flats by wing
    const wingFlatsMap = {};
    wings.forEach((w) => {
      wingFlatsMap[w] = rawList.filter((f) => (f.wing || "A") === w);
    });

    let overallMaxFloor = 1;
    const wingMeta = {};
    const totalWings = wings.length;

    wings.forEach((w, wIdx) => {
      const wList = wingFlatsMap[w];
      const maxF = Math.max(1, ...wList.map((f) => Number(f.floor) || 1));
      if (maxF > overallMaxFloor) overallMaxFloor = maxF;

      const spacing = 8.0;
      const centerX = (wIdx - (totalWings - 1) / 2) * spacing;

      wingMeta[w] = {
        centerX,
        maxFloor: maxF,
        wingWidth: 5.2,
        wingDepth: 4.6,
        unitsCount: wList.length,
      };
    });

    // Compute coordinates for 6 to 8 flats per floorplate
    const formatted = [];
    const counts = { PAID: 0, PENDING: 0, OVERDUE: 0, VACANT: 0 };
    const distinctFloors = new Set();

    wings.forEach((w) => {
      const wList = wingFlatsMap[w];
      const meta = wingMeta[w];

      // Group by floor
      const floorsMap = {};
      wList.forEach((flat) => {
        const floorNum = Number(flat.floor) || 1;
        distinctFloors.add(floorNum);
        if (!floorsMap[floorNum]) floorsMap[floorNum] = [];
        floorsMap[floorNum].push(flat);
      });

      Object.keys(floorsMap).forEach((floorStr) => {
        const floorNum = Number(floorStr);
        const onFloor = floorsMap[floorNum];
        onFloor.sort((a, b) => String(a.number).localeCompare(String(b.number), undefined, { numeric: true }));

        const totalOnFloor = onFloor.length;
        const yPos = 0.6 + (floorNum - 1) * 1.15;

        onFloor.forEach((f, fIdx) => {
          let xOffset = 0;
          let zOffset = 0;
          let dimX = 1.35;
          let dimZ = 1.1;

          // Multi-flat architectural floorplate placement
          if (totalOnFloor <= 2) {
            xOffset = fIdx === 0 ? -1.2 : 1.2;
            zOffset = 0;
            dimX = 1.6;
          } else if (totalOnFloor <= 4) {
            // 2x2 grid around core
            xOffset = (fIdx % 2 === 0 ? -1 : 1) * 1.35;
            zOffset = (Math.floor(fIdx / 2) === 0 ? -1 : 1) * 1.25;
          } else if (totalOnFloor <= 6) {
            // Symmetrical 6-flat high-rise floorplate (3 North, 3 South)
            const col = fIdx % 3; // 0: West, 1: Center, 2: East
            const row = Math.floor(fIdx / 3); // 0: North, 1: South
            xOffset = (col - 1) * 1.55;
            zOffset = (row === 0 ? -1 : 1) * 1.45;
          } else {
            // 8-flat high-rise layout (4 North, 4 South)
            const col = fIdx % 4;
            const row = Math.floor(fIdx / 4);
            xOffset = (col - 1.5) * 1.4;
            zOffset = (row === 0 ? -1 : 1) * 1.45;
          }

          const worldPos = [meta.centerX + xOffset, yPos, zOffset];

          const isVacant = f.occupancy_type === "VACANT";
          const statusVal = f.bill_status || f.status || (isVacant ? "VACANT" : "PAID");

          if (isVacant) counts.VACANT++;
          else if (statusVal === "PAID") counts.PAID++;
          else if (statusVal === "OVERDUE") counts.OVERDUE++;
          else counts.PENDING++;

          const amountStr =
            f.unpaid_amount !== undefined && Number(f.unpaid_amount) > 0
              ? `₹${Number(f.unpaid_amount).toLocaleString("en-IN")}`
              : f.latest_bill_amount !== undefined && Number(f.latest_bill_amount) > 0
              ? `₹${Number(f.latest_bill_amount).toLocaleString("en-IN")}`
              : f.amount || (f.area_sqft ? `₹${(Number(f.area_sqft) * 5.5).toLocaleString("en-IN")}` : "₹7,500");

          const ownerStr = f.resident_name || f.owner || (isVacant ? "Vacant Unit" : `Resident (${f.number})`);

          formatted.push({
            ...f,
            wing: w,
            number: String(f.number).replace(/^[A-Za-z]-?/, ""),
            position: f.position || worldPos,
            dimensions: [dimX, 0.75, dimZ],
            owner: ownerStr,
            resident_name: f.resident_name || ownerStr,
            amount: amountStr,
            numericAmount: Number(f.unpaid_amount || f.latest_bill_amount || 7590),
            status: statusVal,
            bhk: f.bhk || "2BHK",
            area_sqft: f.area_sqft || 1200,
            floor: floorNum,
            occupancy_type: f.occupancy_type || "OWNER_OCCUPIED",
          });
        });
      });
    });

    return {
      formattedFlats: formatted,
      wingsList: wings,
      wingMetadata: wingMeta,
      maxFloor: overallMaxFloor,
      stats: counts,
      allFloors: Array.from(distinctFloors).sort((a, b) => a - b),
    };
  }, [flats]);

  if (use2D) {
    return (
      <div className="relative w-full h-[540px]">
        <div className="w-full h-full rounded-3xl border border-[var(--border-subtle)] shadow-2xl overflow-hidden transition-colors duration-200">
          <FallbackWingMap
            flats={formattedFlats}
            onSelectFlat={onSelectFlat}
            selectedFlat={selectedFlat}
            onSwitchTo3D={() => setUse2D(false)}
          />
        </div>
      </div>
    );
  }

  return (
    <div className="relative w-full h-[540px] bg-[var(--bg-canvas)] rounded-3xl border border-[var(--border-subtle)] overflow-hidden shadow-2xl transition-colors duration-200 select-none">
      {/* Top High-Rise Navigation & HUD Controls Overlay */}
      <div className="absolute top-4 left-4 right-4 z-10 flex flex-wrap items-center justify-between gap-3 pointer-events-none">
        {/* Left Telemetry Card */}
        <div className="bg-[var(--bg-card)]/90 backdrop-blur-md px-4 py-2 rounded-2xl border border-[var(--border-glass)] pointer-events-auto shadow-lg flex items-center gap-3">
          <div className="w-8 h-8 rounded-xl bg-[#F59E0B]/15 text-[#F59E0B] flex items-center justify-center shrink-0">
            <Building className="w-4 h-4" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <span className="text-xs font-bold text-slate-900 dark:text-white">
                3D Society Digital Twin
              </span>
              <span className="text-[10px] font-mono px-2 py-0.2 rounded-full bg-[#14B8A6]/15 text-[#14B8A6] font-semibold border border-[#14B8A6]/30">
                {maxFloor >= 20 ? "SKYSCRAPER BIM" : "HIGH-RISE"}
              </span>
            </div>
            <span className="text-[11px] text-slate-500 dark:text-slate-400 block font-mono">
              {formattedFlats.length} units across {wingsList.length} wing(s) · {maxFloor} Floors
            </span>
          </div>
        </div>

        {/* Right High-Rise Control Stack */}
        <div className="flex items-center gap-2 pointer-events-auto flex-wrap">
          {/* High-Rise Tier Slicer (For 30+ floors) */}
          {maxFloor >= 15 && (
            <div className="flex items-center gap-1 bg-[var(--bg-card)]/90 backdrop-blur-md p-1 rounded-xl border border-[var(--border-glass)] shadow-md text-xs font-mono">
              <span className="text-[10px] text-slate-400 pl-1.5 pr-0.5">Tier:</span>
              {[
                { id: "ALL", label: "All Floors" },
                { id: "LOW", label: "Fl 1-10" },
                { id: "MID", label: "Fl 11-20" },
                { id: "HIGH", label: "Fl 21-30" },
                { id: "PENTHOUSE", label: "Skydeck" },
              ].map((tier) => (
                <button
                  key={tier.id}
                  onClick={() => {
                    setSelectedTier(tier.id);
                    setFocusedFloor(null);
                  }}
                  className={`px-2 py-0.5 rounded-lg text-[10px] transition ${
                    selectedTier === tier.id
                      ? "bg-[#14B8A6] text-white font-bold shadow-sm"
                      : "text-slate-600 dark:text-slate-400 hover:text-white"
                  }`}
                >
                  {tier.label}
                </button>
              ))}
            </div>
          )}

          {/* Quick Floor Level Isolator / Jump Dropdown */}
          <div className="flex items-center gap-1 bg-[var(--bg-card)]/90 backdrop-blur-md p-1 rounded-xl border border-[var(--border-glass)] shadow-md text-xs font-mono">
            <span className="text-[10px] text-slate-400 pl-1">Level:</span>
            <select
              value={focusedFloor || ""}
              onChange={(e) => setFocusedFloor(e.target.value ? Number(e.target.value) : null)}
              className="bg-transparent text-[11px] text-slate-900 dark:text-white font-mono font-semibold focus:outline-none cursor-pointer pr-1"
            >
              <option value="" className="bg-[#131A26] text-white">Full Tower</option>
              {allFloors.map((fl) => (
                <option key={fl} value={fl} className="bg-[#131A26] text-white">
                  Floor {fl} {isRefugeFloor(fl, maxFloor) ? "🛡️ (Refuge)" : ""}
                </option>
              ))}
            </select>
          </div>

          {/* Camera View Angle Buttons */}
          <div className="flex items-center gap-1 bg-[var(--bg-card)]/90 backdrop-blur-md p-1 rounded-xl border border-[var(--border-glass)] shadow-md text-xs font-mono">
            <button
              onClick={() => {
                setCameraPreset("ISO");
                setFocusedFloor(null);
              }}
              title="Isometric Angle"
              className={`px-2 py-1 rounded-lg text-[10px] transition ${
                cameraPreset === "ISO" && !focusedFloor
                  ? "bg-slate-700 text-white font-bold"
                  : "text-slate-600 dark:text-slate-400 hover:bg-black/5 dark:hover:bg-white/5"
              }`}
            >
              Iso
            </button>
            <button
              onClick={() => {
                setCameraPreset("FRONT");
                setFocusedFloor(null);
              }}
              title="Front Elevation"
              className={`px-2 py-1 rounded-lg text-[10px] transition ${
                cameraPreset === "FRONT" && !focusedFloor
                  ? "bg-slate-700 text-white font-bold"
                  : "text-slate-600 dark:text-slate-400 hover:bg-black/5 dark:hover:bg-white/5"
              }`}
            >
              Front
            </button>
            <button
              onClick={() => {
                setCameraPreset("TOP");
                setFocusedFloor(null);
              }}
              title="Top Plan View"
              className={`px-2 py-1 rounded-lg text-[10px] transition ${
                cameraPreset === "TOP" && !focusedFloor
                  ? "bg-slate-700 text-white font-bold"
                  : "text-slate-600 dark:text-slate-400 hover:bg-black/5 dark:hover:bg-white/5"
              }`}
            >
              Top
            </button>
          </div>

          {/* 2D Elevation Map Toggle */}
          <button
            onClick={() => setUse2D(true)}
            className="px-3 py-1.5 rounded-xl bg-[var(--bg-card)]/90 hover:bg-[var(--bg-card)] border border-[var(--border-glass)] text-slate-700 dark:text-slate-300 hover:text-white text-xs font-semibold flex items-center gap-1.5 transition shadow-md"
          >
            <Layers className="w-3.5 h-3.5 text-[#F59E0B]" />
            <span>2D Elevation</span>
          </button>
        </div>
      </div>

      {/* Floating Hover Information Card */}
      {hoveredFlat && (
        <div className="absolute bottom-16 left-1/2 -translate-x-1/2 z-20 bg-[var(--bg-card)]/95 backdrop-blur-xl px-5 py-3 rounded-2xl border border-[var(--border-glass)] shadow-2xl text-center pointer-events-none min-w-[250px] animate-in fade-in zoom-in-95 duration-150">
          <div className="flex items-center justify-center gap-2 mb-1">
            <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: getFlatStatusColor(hoveredFlat) }} />
            <span className="text-sm font-bold text-slate-900 dark:text-white font-mono">
              Flat {hoveredFlat.wing}-{hoveredFlat.number}
            </span>
            <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-black/5 dark:bg-white/10 text-slate-600 dark:text-slate-300 font-semibold">
              {hoveredFlat.bhk}
            </span>
          </div>
          <div className="text-xs text-slate-700 dark:text-slate-300 font-medium truncate">
            {hoveredFlat.owner}
          </div>
          <div className="flex items-center justify-center gap-3 mt-1.5 pt-1.5 border-t border-[var(--border-subtle)] text-[11px] font-mono">
            <span className="text-[#F59E0B] font-bold">{hoveredFlat.amount}</span>
            <span className="text-slate-400">•</span>
            <span className="text-slate-500">Floor {hoveredFlat.floor}</span>
            <span className="text-slate-400">•</span>
            <span className="font-bold uppercase text-[10px]" style={{ color: getFlatStatusColor(hoveredFlat) }}>
              {hoveredFlat.status}
            </span>
          </div>
        </div>
      )}

      {/* Amenity & Refuge Information Slide-over Modal */}
      {activeAmenityModal && (
        <div className="absolute top-20 right-4 z-20 w-80 bg-[var(--bg-card)]/95 backdrop-blur-2xl p-4 rounded-2xl border border-[var(--border-glass)] shadow-2xl space-y-3 animate-in fade-in slide-in-from-right-4 duration-200">
          <div className="flex items-center justify-between pb-2 border-b border-[var(--border-subtle)]">
            <div className="flex items-center gap-2">
              {activeAmenityModal.isRefuge ? (
                <ShieldAlert className="w-4 h-4 text-orange-400" />
              ) : (
                <Sparkles className="w-4 h-4 text-[#14B8A6]" />
              )}
              <h5 className="text-xs font-bold font-mono text-slate-900 dark:text-white">
                {activeAmenityModal.title}
              </h5>
            </div>
            <button
              onClick={() => setActiveAmenityModal(null)}
              className="text-slate-400 hover:text-white text-xs font-mono p-1"
            >
              ✕
            </button>
          </div>
          <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
            {activeAmenityModal.description}
          </p>
          <div className="p-2.5 rounded-xl bg-black/5 dark:bg-white/5 border border-[var(--border-subtle)] text-[10px] font-mono space-y-1">
            <div className="flex justify-between">
              <span className="text-slate-400">Statutory Compliance:</span>
              <span className="text-[#14B8A6] font-semibold">{activeAmenityModal.compliance}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-400">AMC / Vendor Lead:</span>
              <span className="text-slate-200">{activeAmenityModal.vendor}</span>
            </div>
          </div>
        </div>
      )}

      {/* 3D WebGL Canvas */}
      <ThreeErrorBoundary flats={formattedFlats} onSelectFlat={onSelectFlat} selectedFlat={selectedFlat}>
        <Suspense
          fallback={
            <div className="w-full h-full flex flex-col items-center justify-center gap-3 bg-[var(--bg-canvas)]">
              <div className="w-10 h-10 border-4 border-[#F59E0B]/30 border-t-[#F59E0B] rounded-full animate-spin" />
              <span className="text-xs font-mono text-slate-500">Loading High-Rise Skyscraper Twin...</span>
            </div>
          }
        >
          <Canvas
            camera={{
              position: [Math.max(10, wingsList.length * 5), Math.max(8, maxFloor * 0.9), Math.max(14, wingsList.length * 7)],
              fov: 42,
            }}
            gl={{ antialias: true, alpha: true }}
          >
            <SocietyScene
              flats={formattedFlats}
              wingsList={wingsList}
              wingMetadata={wingMetadata}
              maxFloor={maxFloor}
              selectedFlat={selectedFlat}
              onSelectFlat={onSelectFlat}
              hoveredFlat={hoveredFlat}
              setHoveredFlat={setHoveredFlat}
              statusFilter={statusFilter}
              selectedTier={selectedTier}
              focusedFloor={focusedFloor}
              onSelectRefuge={(refuge) => {
                setActiveAmenityModal({
                  title: `Refuge Area — Wing ${refuge.wing} Floor ${refuge.floor}`,
                  isRefuge: true,
                  description:
                    "Statutory NBC 2016 Part 4 mandated fire safety refuge floor. Dedicated cantilevered open-air assembly zone with direct access to pressurized fire staircases and wet riser hydrant valves.",
                  compliance: "CFO NOC Certified ✓",
                  vendor: "Kirloskar Fire Pumps AMC",
                });
              }}
              onSelectAmenity={(amenity) => {
                setActiveAmenityModal({
                  title: amenity.name,
                  isRefuge: false,
                  description:
                    amenity.type === "SKYDECK"
                      ? "High-rise terrace amenity zone featuring a 45kW rooftop grid-tied solar photovoltaic array, stargazing pergola, and resident sky lounge."
                      : amenity.type === "POOL"
                      ? "Chlorine-treated 25m swimming pool and toddler splash deck with automated filtration cycle and poolside emergency rescue station."
                      : "Multi-purpose community hall, indoor badminton court, gym, and table tennis facility for society members.",
                  compliance: "Society By-law Approved",
                  vendor: "Vastu Facility Management & AMC",
                });
              }}
              isDark={isDark}
              cameraPreset={cameraPreset}
            />
          </Canvas>
        </Suspense>
      </ThreeErrorBoundary>

      {/* Legend & High-Rise Status Footer */}
      <div className="absolute bottom-3 left-4 right-4 flex items-center justify-between text-xs text-slate-600 dark:text-slate-400 bg-[var(--bg-card)]/85 backdrop-blur-md px-4 py-2 rounded-2xl border border-[var(--border-glass)] pointer-events-none shadow-md flex-wrap gap-2">
        <div className="flex items-center gap-3 pointer-events-auto flex-wrap">
          <button
            onClick={() => setStatusFilter((prev) => (prev === "PAID" ? "ALL" : "PAID"))}
            className="flex items-center gap-1.5 text-slate-700 dark:text-slate-300 hover:text-teal-400 transition"
          >
            <span className="w-2.5 h-2.5 rounded-full bg-[#14B8A6] shadow-sm shadow-[#14B8A6]/50" />
            <span className="font-semibold text-xs">Paid</span>
            <span className="text-[10px] font-mono opacity-60">({stats.PAID})</span>
          </button>
          <button
            onClick={() => setStatusFilter((prev) => (prev === "PENDING" ? "ALL" : "PENDING"))}
            className="flex items-center gap-1.5 text-slate-700 dark:text-slate-300 hover:text-amber-400 transition"
          >
            <span className="w-2.5 h-2.5 rounded-full bg-[#F59E0B] shadow-sm shadow-[#F59E0B]/50" />
            <span className="font-semibold text-xs">Pending</span>
            <span className="text-[10px] font-mono opacity-60">({stats.PENDING})</span>
          </button>
          <button
            onClick={() => setStatusFilter((prev) => (prev === "OVERDUE" ? "ALL" : "OVERDUE"))}
            className="flex items-center gap-1.5 text-slate-700 dark:text-slate-300 hover:text-rose-400 transition"
          >
            <span className="w-2.5 h-2.5 rounded-full bg-[#E11D48] shadow-sm shadow-[#E11D48]/50" />
            <span className="font-semibold text-xs">Overdue</span>
            <span className="text-[10px] font-mono opacity-60">({stats.OVERDUE})</span>
          </button>
          <button
            onClick={() => setStatusFilter((prev) => (prev === "VACANT" ? "ALL" : "VACANT"))}
            className="flex items-center gap-1.5 text-slate-700 dark:text-slate-300 hover:text-slate-400 transition"
          >
            <span className="w-2.5 h-2.5 rounded-full bg-[#64748B] shadow-sm shadow-[#64748B]/50" />
            <span className="font-semibold text-xs">Vacant</span>
            <span className="text-[10px] font-mono opacity-60">({stats.VACANT})</span>
          </button>

          <span className="text-slate-400">|</span>

          {/* Refuge & Amenity Indicators */}
          <span className="flex items-center gap-1.5 text-orange-400 font-mono text-[11px]">
            <Flame className="w-3 h-3 text-orange-400" />
            <span>NBC Refuge Balconies</span>
          </span>
          <span className="flex items-center gap-1.5 text-sky-400 font-mono text-[11px]">
            <Sun className="w-3 h-3 text-sky-400" />
            <span>Rooftop Solar & Skydeck</span>
          </span>
        </div>

        <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
          Rotate: Drag · Zoom: Scroll · Inspect: Click Flat / Refuge / Skydeck
        </span>
      </div>
    </div>
  );
}

export default SocietyTower3D;