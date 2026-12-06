import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { api } from "./api/client";
import AdminDashboard from "./components/AdminDashboard";
import AuthScreen from "./components/AuthScreen";
import CampusMap, {
  PRESET_STOPS,
  haversineRoadKm,
  type MapLocation,
} from "./components/CampusMap";
import ConfirmDialog from "./components/ConfirmDialog";
import DriverBookingModal from "./components/DriverBookingModal";
import DriverHome from "./components/DriverHome";
import HistoryPage from "./components/HistoryPage";
import FeedbackModal from "./components/FeedbackModal";
import LocationPickerModal from "./components/LocationPickerModal";
import LocationSearchInput from "./components/LocationSearchInput";
import MatchCard from "./components/MatchCard";
import PassengerHome from "./components/PassengerHome";
import OfferVerificationPopup from "./components/OfferVerificationPopup";
import ProfileAndVerification from "./components/ProfileAndVerification";
import { RideRequestsPage } from "./components/ProviderRequests";
import { Button, Icon, MatchRing, type IconName } from "./components/ui";
import {
  completeRedirectSignIn,
  getFreshAuthToken,
  getStoredToken,
  isDevAuthEnabled,
  isFirebaseConfigured,
  logoutSession,
  stripOuterQuotes,
} from "./lib/firebase";
import type {
  HomeDashboardOut,
  IncomingRequestsResponse,
  MatchCardOut,
  PricingBreakdownOut,
  RebalanceEventOut,
  TerrainType,
  TripsListResponse,
  TripTimelineItem,
  UserOut,
  WeatherCondition,
} from "./types/api";
import {
  getFilledSeats,
  INITIAL_OFFERED_RIDES,
  INITIAL_RIDE_REQUESTS,
  type LiveRideRequest,
  type OfferedRide,
  type RequestStatus,
  type RideRequest,
} from "./types/commute";

function formatPublishedAgo(iso?: string): string {
  if (!iso) return "recently";
  const ts = new Date(iso).getTime();
  if (Number.isNaN(ts)) return "recently";
  const diffSec = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  if (diffSec < 60) return "just now";
  const mins = Math.floor(diffSec / 60);
  if (mins < 60) return `${mins} min ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs} ${hrs === 1 ? "hr" : "hrs"} ago`;
  const days = Math.floor(hrs / 24);
  return `${days} ${days === 1 ? "day" : "days"} ago`;
}

function Logo({ onClick }: { onClick?: () => void }) {
  return (
    <div
      className="logo"
      aria-label="CommuteX home"
      onClick={onClick}
      style={onClick ? { cursor: "pointer" } : undefined}
    >
      <span className="logo-mark">
        <svg viewBox="0 0 32 32" aria-hidden="true">
          <path d="M7 8c4 0 4 5 8 5s4-5 8-5M7 24c4 0 4-5 8-5s4 5 8 5" />
          <circle cx="7" cy="8" r="2" />
          <circle cx="23" cy="24" r="2" />
        </svg>
      </span>
      <span>
        Commute<span>X</span>
      </span>
    </div>
  );
}

type CommuteMode = "passenger" | "driver";

const COMMUTE_MODE_KEY = "commutex.commuteMode";
const LIVE_REQUEST_KEY = "commutex.liveRideRequest";

const passengerNavItems = [
  { id: "home", label: "Home", short: "Home", icon: "home" as IconName },
  { id: "find", label: "Find a Ride", short: "Find", icon: "search" as IconName },
  { id: "trips", label: "My Trips", short: "Trips", icon: "calendar" as IconName },
  { id: "history", label: "History", short: "History", icon: "clock" as IconName },
];

const driverNavItems = [
  { id: "home", label: "Dashboard", short: "Home", icon: "home" as IconName },
  {
    id: "requests",
    label: "Ride Requests",
    short: "Requests",
    icon: "inbox" as IconName,
  },
  { id: "trips", label: "My Trips", short: "Trips", icon: "calendar" as IconName },
  { id: "history", label: "History", short: "History", icon: "clock" as IconName },
];

const ADMIN_IDENTIFIERS = new Set(
  [
    stripOuterQuotes(import.meta.env.VITE_ADMIN_IDS),
    stripOuterQuotes(import.meta.env.VITE_ADMIN_EMAILS),
  ]
    .join(",")
    .split(",")
    .map((v) => stripOuterQuotes(v).toLowerCase())
    .filter(Boolean)
);

function isAdminUser(account: UserOut | null): boolean {
  if (!account) return false;
  if (ADMIN_IDENTIFIERS.size > 0) {
    const candidates = [account.id, account.firebase_uid, account.email];
    return candidates.some(
      (val) => typeof val === "string" && ADMIN_IDENTIFIERS.has(val.trim().toLowerCase())
    );
  }
  return account.role === "admin";
}

function isAdminPath(): boolean {
  if (typeof window === "undefined") return false;
  return window.location.pathname.replace(/\/+$/, "") === "/admin";
}

const DEPARTURE_SLOTS = ["07:45", "08:00", "08:15", "08:30", "09:00"];
const OFFLINE_PREVIEW_ALLOWED = !isFirebaseConfigured && isDevAuthEnabled;

// Dev-only bypass so the UI can be reviewed without Firebase sign-in.
// Never active in production builds.
function isPreviewBypass(): boolean {
  if (!import.meta.env.DEV || typeof window === "undefined") return false;
  return (
    window.location.pathname.replace(/\/+$/, "") === "/preview" ||
    new URLSearchParams(window.location.search).has("preview")
  );
}

const PREVIEW_BYPASS = isPreviewBypass();

const PREVIEW_USER_BASE: UserOut = {
  id: "preview-user",
  firebase_uid: null,
  full_name: "Aditya Sharma",
  initials: "AS",
  email: "aditya.sharma@rbu.ac.in",
  phone: null,
  campus_name: "RBU Campus",
  home_area: "Palampur",
  is_verified: true,
  auth_provider: "preview",
  avatar_tone: "green",
  shared_trips_count: 18,
  department: "B.Tech CSE",
  academic_year: "3rd Year",
  bio: "Daily morning commuter along Palampur - RBU corridor.",
  profession: "student",
  role: "user",
  student_id_number: "RBU2023CS014",
  student_verification_status: "unverified",
  driving_license_number: "",
  driver_verification_status: "unverified",
  is_suspended: false,
  is_banned: false,
  negative_report_count: 0,
  rating_avg: 4.8,
  rating_count: 6,
  commute_preference: null,
  vehicles: [],
};

const PREVIEW_USER: UserOut = PREVIEW_BYPASS
  ? {
      ...PREVIEW_USER_BASE,
      driver_verification_status: "verified",
      student_verification_status: "verified",
      wallet_balance_inr: 250,
    }
  : PREVIEW_USER_BASE;

const PREVIEW_MATCHES: MatchCardOut[] = [
  {
    trip_id: "m-1",
    driver: {
      id: "drv-1",
      full_name: "Aman Sharma",
      initials: "AS",
      campus_name: "RBU Campus",
      is_verified: true,
      avatar_tone: "green",
      email: "aman.sharma@rbu.ac.in",
      phone: "+91 98160 22114",
      vehicle_label: "Maruti Swift",
      vehicle_registration: "HP 37 B 4821",
      shared_trips_count: 24,
    },
    origin_name: "Palampur",
    destination_name: "RBU Campus",
    departure_at: new Date().toISOString(),
    departure_label: "08:05 AM",
    match_score: 94,
    route_overlap_pct: 96,
    time_compatibility_pct: 91,
    time_diff_minutes: 5,
    detour_km: 1.2,
    available_seats: 2,
    total_seats: 3,
    has_ac: true,
    vehicle_type: "car",
    fare_inr: 50,
    estimated_saving_inr: 42,
    explanation: "96% route overlap along the Palampur–RBU corridor.",
    created_at: new Date(Date.now() - 18 * 60000).toISOString(),
  },
  {
    trip_id: "m-2",
    driver: {
      id: "drv-2",
      full_name: "Neha Kapoor",
      initials: "NK",
      campus_name: "RBU Campus",
      is_verified: true,
      avatar_tone: "sand",
      email: "neha.kapoor@rbu.ac.in",
      phone: "+91 98160 77320",
      vehicle_label: "Hyundai i20",
      vehicle_registration: "HP 37 C 1904",
      shared_trips_count: 19,
    },
    origin_name: "Palampur",
    destination_name: "RBU Campus",
    departure_at: new Date().toISOString(),
    departure_label: "08:10 AM",
    match_score: 89,
    route_overlap_pct: 92,
    time_compatibility_pct: 86,
    time_diff_minutes: 10,
    detour_km: 0.8,
    available_seats: 1,
    total_seats: 2,
    has_ac: true,
    vehicle_type: "car",
    fare_inr: 45,
    estimated_saving_inr: 38,
    explanation: "Minimal 0.8 km detour with matching morning schedule.",
    created_at: new Date(Date.now() - 42 * 60000).toISOString(),
  },
  {
    trip_id: "m-3",
    driver: {
      id: "drv-3",
      full_name: "Arjun Mehta",
      initials: "AM",
      campus_name: "RBU Campus",
      is_verified: true,
      avatar_tone: "blue",
      shared_trips_count: 15,
    },
    origin_name: "Palampur",
    destination_name: "RBU Campus",
    departure_at: new Date().toISOString(),
    departure_label: "07:50 AM",
    match_score: 84,
    route_overlap_pct: 88,
    time_compatibility_pct: 82,
    time_diff_minutes: 10,
    detour_km: 1.6,
    available_seats: 3,
    total_seats: 3,
    has_ac: false,
    vehicle_type: "car",
    fare_inr: 40,
    estimated_saving_inr: 35,
    explanation: "3 open seats along the same highway corridor.",
    created_at: new Date(Date.now() - 125 * 60000).toISOString(),
  },
];

const PREVIEW_REBALANCE_EVENTS: RebalanceEventOut[] = [
  {
    id: "reb-preview-1",
    cancelled_trip_id: "tr-preview-cancelled",
    passenger_id: "preview-user",
    selected_trip_id: null,
    candidates: [
      {
        trip_id: "m-2",
        driver_name: "Neha Kapoor",
        driver_initials: "NK",
        avatar_tone: "green",
        vehicle_type: "car",
        departure_at: new Date().toISOString(),
        departure_label: "08:05 AM",
        available_seats: 2,
        match_score: 92,
        detour_km: 1.0,
      },
      {
        trip_id: "m-3",
        driver_name: "Arjun Mehta",
        driver_initials: "AM",
        avatar_tone: "blue",
        vehicle_type: "car",
        departure_at: new Date().toISOString(),
        departure_label: "08:15 AM",
        available_seats: 1,
        match_score: 87,
        detour_km: 1.6,
      },
    ],
    total_affected_passengers: 3,
    reassigned_passengers: 1,
    status: "pending",
    created_at: new Date().toISOString(),
  },
];

const PREVIEW_TRIPS: TripsListResponse = {
  upcoming: [
    {
      id: "tr-1",
      role: "passenger",
      driver: PREVIEW_MATCHES[0].driver,
      origin_name: "Palampur",
      origin_landmark: "Neugal Café pickup",
      destination_name: "RBU Campus",
      destination_gate: "Main Gate",
      departure_at: new Date(Date.now() + 42 * 60000).toISOString(),
      total_seats: 3,
      available_seats: 1,
      vehicle_type: "car",
      has_ac: true,
      status: "upcoming",
      request_id: null,
      request_status: "confirmed",
      match_score: 94,
      estimated_saving_inr: 42,
      estimated_co2_kg: 2.4,
      created_at: new Date(Date.now() - 20 * 60000).toISOString(),
      passengers: [
        { id: "p-1", full_name: "Aditya Sharma", initials: "AS", status: "confirmed" },
        { id: "p-2", full_name: "Rohan Kapoor", initials: "RK", status: "confirmed" },
      ],
    },
  ],
  active: [],
  completed: [
    {
      id: "tr-completed-1",
      role: "passenger",
      driver: PREVIEW_MATCHES[1].driver,
      origin_name: "Palampur",
      origin_landmark: "Near Neugal Café",
      destination_name: "RBU Campus",
      destination_gate: "Main Gate",
      departure_at: new Date(Date.now() - 4 * 86400000).toISOString(),
      total_seats: 3,
      available_seats: 1,
      vehicle_type: "car",
      has_ac: true,
      status: "completed",
      request_id: null,
      request_status: "confirmed",
      seats_requested: 1,
      fare_inr: 45,
      match_score: 92,
      estimated_saving_inr: 42,
      estimated_co2_kg: 2.4,
      created_at: new Date(Date.now() - 20 * 60000).toISOString(),
      passengers: [
        { id: "p-1", full_name: "Aditya Sharma", initials: "AS", status: "confirmed" },
        { id: "p-2", full_name: "Neha Kapoor", initials: "NK", status: "confirmed" },
      ],
    },
    {
      id: "tr-completed-driver-1",
      role: "driver",
      driver: {
        id: "preview-user",
        full_name: "Aditya Sharma",
        initials: "AS",
        campus_name: "RBU Campus",
        is_verified: true,
        avatar_tone: "green",
        shared_trips_count: 18,
        email: "aditya.sharma@rbu.ac.in",
        phone: "+91 98160 11042",
        vehicle_label: "Maruti Swift",
        vehicle_registration: "HP 37 A 6023",
        vehicle_type: "car",
        has_ac: true,
      },
      origin_name: "Palampur",
      origin_landmark: "Near Neugal Café",
      destination_name: "RBU Campus",
      destination_gate: "Main Gate",
      departure_at: new Date(Date.now() - 2 * 86400000).toISOString(),
      total_seats: 3,
      available_seats: 0,
      vehicle_type: "car",
      has_ac: true,
      status: "completed",
      request_id: null,
      request_status: null,
      match_score: null,
      estimated_saving_inr: 0,
      estimated_co2_kg: 5.1,
      total_fare_inr: 120,
      distance_traveled_km: 12.4,
      created_at: new Date(Date.now() - 3 * 86400000).toISOString(),
      passengers: [
        { id: "p-3", full_name: "Riya Verma", initials: "RV", status: "completed" },
        { id: "p-4", full_name: "Siddharth Rana", initials: "SR", status: "completed" },
        { id: "p-5", full_name: "Ananya Katoch", initials: "AK", status: "completed" },
      ],
    },
  ],
  cancelled: [
    {
      id: "tr-cancelled-1",
      role: "passenger",
      driver: PREVIEW_MATCHES[0].driver,
      origin_name: "Palampur",
      origin_landmark: "Near Neugal Café",
      destination_name: "RBU Campus",
      destination_gate: "Main Gate",
      departure_at: new Date(Date.now() - 6 * 86400000).toISOString(),
      total_seats: 3,
      available_seats: 2,
      vehicle_type: "car",
      has_ac: true,
      status: "cancelled",
      request_id: "req-preview-cancelled",
      request_status: "declined",
      match_score: 81,
      estimated_saving_inr: 36,
      estimated_co2_kg: 0,
      created_at: new Date(Date.now() - 7 * 86400000).toISOString(),
      passengers: [],
    },
  ],
};

function greetingForNow(): string {
  const hour = new Date().getHours();
  if (hour < 12) return "Good morning";
  if (hour < 17) return "Good afternoon";
  return "Good evening";
}

function formatTime24To12(timeStr: string): string {
  const [hStr, mStr] = timeStr.split(":");
  const h = Number(hStr ?? 8);
  const m = Number(mStr ?? 0);
  const ampm = h >= 12 ? "PM" : "AM";
  const h12 = h % 12 || 12;
  return `${String(h12).padStart(2, "0")}:${String(m).padStart(2, "0")} ${ampm}`;
}

function formatInr(val: string | number): string {
  const num = Number(val);
  if (Number.isNaN(num)) return String(val);
  return Math.round(num).toLocaleString("en-IN");
}

function mapIncomingToUi(
  data: IncomingRequestsResponse,
  pausedIds: Set<string>
): { rides: OfferedRide[]; requests: RideRequest[] } {
  const rides: OfferedRide[] = data.offered_rides.map((t) => {
    const dt = new Date(t.departure_at);
    return {
      id: t.id,
      origin: t.origin_name,
      originDetail: t.origin_landmark || "Pickup Stop",
      destination: t.destination_name,
      destinationDetail: t.destination_gate || "Main Gate",
      dateLabel: dt.toLocaleDateString("en-US", {
        weekday: "short",
        day: "numeric",
        month: "short",
      }),
      departureTime: dt.toLocaleTimeString("en-US", {
        hour: "2-digit",
        minute: "2-digit",
        hour12: true,
      }),
      vehicleType: t.vehicle_type === "bike" ? "Bike" : "Car",
      totalSeats: t.total_seats,
      maxDetourKm: 2,
      pickupFlexibilityMin: 15,
      airConditioned: t.has_ac,
      paused: Boolean(t.is_paused) || pausedIds.has(t.id),
    };
  });

  const statusMap: Record<string, RequestStatus> = {
    requested: "pending",
    confirmed: "accepted",
    declined: "rejected",
  };

  const requests: RideRequest[] = data.requests.map((r) => ({
    id: r.id,
    rideId: r.trip_id,
    requesterName: r.requester_name,
    requesterInitials: r.requester_initials,
    requesterTone: r.requester_tone,
    requesterProfilePicture: r.requester_profile_picture,
    requesterEmail: r.requester_email,
    requesterPhone: r.requester_phone,
    department: `${r.campus_name.replace(" Campus", "")} Student`,
    sharedTripsCount: r.shared_trips_count,
    pickupPoint: r.pickup_name,
    detourKm: r.detour_km,
    overlapPercent: r.route_overlap_pct,
    matchScore: r.match_score,
    seatsRequested: r.seats_requested,
    requestedAt: new Date(r.created_at).toLocaleTimeString("en-US", {
      hour: "2-digit",
      minute: "2-digit",
    }),
    note: `Pickup near ${r.pickup_name}`,
    status: statusMap[r.status] ?? "pending",
    estimatedShareSaving: Math.round(Number(r.estimated_saving_inr) || 42),
  }));

  return { rides, requests };
}

type ProfileSection = "personal" | "student" | "driver" | "wallet" | "reviews";

const passengerBottomNavItems = [
  { id: "home", label: "Home", icon: "home" as IconName },
  { id: "find", label: "Find", icon: "car" as IconName },
  { id: "trips", label: "Trips", icon: "calendar" as IconName },
  { id: "history", label: "History", icon: "clock" as IconName },
];

const driverBottomNavItems = [
  { id: "home", label: "Drive", icon: "car" as IconName },
  { id: "requests", label: "Requests", icon: "inbox" as IconName },
  { id: "trips", label: "Trips", icon: "calendar" as IconName },
  { id: "history", label: "History", icon: "clock" as IconName },
];

function Header({
  active,
  setActive,
  onOpenProfileSection,
  showRebalance,
  onSignOut,
  user,
  isAdmin,
  hasUnread,
  pendingCount,
  mode,
  onModeChange,
}: {
  active: string;
  setActive: (id: string) => void;
  onOpenProfileSection: (sec: ProfileSection) => void;
  showRebalance: () => void;
  onSignOut: () => void;
  user: UserOut;
  isAdmin: boolean;
  hasUnread: boolean;
  pendingCount: number;
  mode: CommuteMode;
  onModeChange: (mode: CommuteMode) => void;
}) {
  const [menuOpen, setMenuOpen] = useState(false);
  const firstName = user.full_name.split(" ")[0] || user.full_name;
  const modeNavItems = mode === "driver" ? driverNavItems : passengerNavItems;
  const bottomNavItems =
    mode === "driver" ? driverBottomNavItems : passengerBottomNavItems;
  const visibleNavItems = isAdmin
    ? [
        ...modeNavItems,
        { id: "admin", label: "Admin", short: "Admin", icon: "shield" as IconName },
      ]
    : modeNavItems;

  useEffect(() => {
    if (!menuOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setMenuOpen(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [menuOpen]);

  const handleDrawerNav = (id: string) => {
    setMenuOpen(false);
    setActive(id);
  };

  const handleDrawerProfile = (sec: ProfileSection) => {
    setMenuOpen(false);
    onOpenProfileSection(sec);
  };

  const handleModeChange = (next: CommuteMode) => {
    setMenuOpen(false);
    if (next !== mode) onModeChange(next);
  };

  return (
    <>
      <header className="topbar">
        <div className="topbar-left">
          <button
            type="button"
            className="icon-btn mobile-menu-btn"
            aria-label="Open menu and commute mode"
            aria-expanded={menuOpen}
            onClick={() => setMenuOpen(true)}
          >
            <Icon name="menu" size={20} />
          </button>
          <Logo onClick={() => setActive("home")} />
        </div>
        <nav className="desktop-nav" aria-label="Primary navigation">
          {visibleNavItems.map((item) => (
            <button
              key={item.id}
              type="button"
              className={active === item.id ? "active" : ""}
              onClick={() => setActive(item.id)}
            >
              {item.label}
              {item.id === "requests" && pendingCount > 0 && (
                <span className="nav-badge">{pendingCount}</span>
              )}
            </button>
          ))}
        </nav>
        <div className="header-actions">
          <div className="mode-switch" role="group" aria-label="Commute mode">
            <button
              type="button"
              className={mode === "passenger" ? "active" : ""}
              aria-pressed={mode === "passenger"}
              onClick={() => onModeChange("passenger")}
            >
              Passenger
            </button>
            <button
              type="button"
              className={mode === "driver" ? "active" : ""}
              aria-pressed={mode === "driver"}
              onClick={() => onModeChange("driver")}
            >
              Driver
            </button>
          </div>
          <button
            type="button"
            className="icon-btn notification"
            onClick={showRebalance}
            aria-label="Notifications"
            title="View trip disruption rebalance"
          >
            <Icon name="bell" />
            {hasUnread && <span />}
          </button>
          <button
            type="button"
            className={`profile-btn ${active === "profile" ? "active" : ""}`}
            aria-label="Account"
            onClick={() => onOpenProfileSection("personal")}
          >
            <span className="profile-avatar-circle">{user.initials}</span>
            <div className="profile-btn-meta">
              <b>{firstName}</b>
              <small>
                {user.campus_name.replace(" Campus", "")}{" "}
                {mode === "driver" ? "Driver" : "Student"}
              </small>
            </div>
            <span className="profile-mobile-label">Account</span>
            <Icon name="chevron" size={15} />
          </button>
        </div>
      </header>

      {menuOpen && (
        <div
          className="mobile-drawer-overlay"
          role="dialog"
          aria-modal="true"
          aria-label="Commute mode, navigation and settings"
          onMouseDown={() => setMenuOpen(false)}
        >
          <aside
            className="mobile-drawer"
            onMouseDown={(e) => e.stopPropagation()}
          >
            <div className="mobile-drawer-head">
              <Logo onClick={() => handleDrawerNav("home")} />
              <button
                type="button"
                className="icon-btn"
                aria-label="Close menu"
                onClick={() => setMenuOpen(false)}
              >
                <Icon name="close" size={18} />
              </button>
            </div>

            <button
              type="button"
              className="mobile-drawer-user"
              onClick={() => handleDrawerProfile("personal")}
            >
              <span className="mobile-drawer-avatar">{user.initials}</span>
              <div className="mobile-drawer-user-info">
                <strong>{user.full_name}</strong>
                <small>{user.email || user.campus_name}</small>
              </div>
              <Icon name="chevron" size={16} />
            </button>

            <div className="mobile-drawer-body">
              <p className="mobile-drawer-label">COMMUTE MODE</p>
              <div className="mode-options">
                <button
                  type="button"
                  className={`mode-option ${mode === "passenger" ? "active" : ""}`}
                  onClick={() => handleModeChange("passenger")}
                  aria-pressed={mode === "passenger"}
                >
                  <span className="mode-option-icon">
                    <Icon name="user" size={17} />
                  </span>
                  <span>
                    <strong>Passenger</strong>
                    <small>Find rides &amp; split fares</small>
                  </span>
                  {mode === "passenger" && <Icon name="check" size={15} />}
                </button>
                <button
                  type="button"
                  className={`mode-option ${mode === "driver" ? "active" : ""}`}
                  onClick={() => handleModeChange("driver")}
                  aria-pressed={mode === "driver"}
                >
                  <span className="mode-option-icon">
                    <Icon name="car" size={17} />
                  </span>
                  <span>
                    <strong>Driver</strong>
                    <small>Offer seats &amp; earn</small>
                  </span>
                  {mode === "driver" && <Icon name="check" size={15} />}
                </button>
              </div>

              <p className="mobile-drawer-label">
                {mode === "driver" ? "DRIVER NAVIGATION" : "PASSENGER NAVIGATION"}
              </p>
              <div className="mobile-drawer-list">
                <button
                  type="button"
                  className={active === "home" ? "active" : ""}
                  onClick={() => handleDrawerNav("home")}
                >
                  <Icon name="home" size={18} />
                  <span>{mode === "driver" ? "Driver Dashboard" : "Home"}</span>
                </button>
                {mode === "passenger" && (
                  <button
                    type="button"
                    className={active === "find" ? "active" : ""}
                    onClick={() => handleDrawerNav("find")}
                  >
                    <Icon name="search" size={18} />
                    <span>Find a Ride</span>
                  </button>
                )}
                {mode === "driver" && (
                  <button
                    type="button"
                    className={active === "requests" ? "active" : ""}
                    onClick={() => handleDrawerNav("requests")}
                  >
                    <Icon name="inbox" size={18} />
                    <span>Ride Requests</span>
                    {pendingCount > 0 && (
                      <b className="mobile-drawer-badge">{pendingCount}</b>
                    )}
                  </button>
                )}
                <button
                  type="button"
                  className={active === "trips" ? "active" : ""}
                  onClick={() => handleDrawerNav("trips")}
                >
                  <Icon name="calendar" size={18} />
                  <span>My Trips</span>
                </button>
                <button
                  type="button"
                  className={active === "history" ? "active" : ""}
                  onClick={() => handleDrawerNav("history")}
                >
                  <Icon name="clock" size={18} />
                  <span>Commute History</span>
                </button>
                {isAdmin && (
                  <button
                    type="button"
                    className={active === "admin" ? "active" : ""}
                    onClick={() => handleDrawerNav("admin")}
                  >
                    <Icon name="shield" size={18} />
                    <span>Admin Console</span>
                  </button>
                )}
              </div>

              <p className="mobile-drawer-label">QUICK ACTION</p>
              <div className="mobile-drawer-list">
                {mode === "passenger" ? (
                  <button type="button" onClick={() => handleDrawerNav("offer")}>
                    <Icon name="plus" size={18} />
                    <span>Offer a Ride</span>
                  </button>
                ) : (
                  <button type="button" onClick={() => handleDrawerNav("find")}>
                    <Icon name="search" size={18} />
                    <span>Find a Ride</span>
                  </button>
                )}
              </div>

              <p className="mobile-drawer-label">ACCOUNT &amp; MORE SETTINGS</p>
              <div className="mobile-drawer-list">
                <button
                  type="button"
                  onClick={() => handleDrawerProfile("personal")}
                >
                  <Icon name="user" size={18} />
                  <span>Account &amp; Profile Details</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleDrawerProfile("student")}
                >
                  <Icon name="shield" size={18} />
                  <span>Student ID Verification</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleDrawerProfile("driver")}
                >
                  <Icon name="settings" size={18} />
                  <span>Driver &amp; Vehicle Settings</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleDrawerProfile("wallet")}
                >
                  <Icon name="wallet" size={18} />
                  <span>Security Wallet</span>
                  <span className="mobile-drawer-pill">
                    ₹{Number(user.wallet_balance_inr ?? 0).toFixed(0)}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => handleDrawerNav("history")}
                >
                  <Icon name="leaf" size={18} />
                  <span>Impact &amp; Savings</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleDrawerProfile("reviews")}
                >
                  <Icon name="spark" size={18} />
                  <span>Ratings &amp; Feedback</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMenuOpen(false);
                    showRebalance();
                  }}
                >
                  <Icon name="bell" size={18} />
                  <span>Disruption Rebalance Alerts</span>
                  {hasUnread && <span className="mobile-drawer-dot" />}
                </button>
              </div>
            </div>

            <div className="mobile-drawer-footer">
              <button
                type="button"
                className="mobile-drawer-signout"
                onClick={() => {
                  setMenuOpen(false);
                  onSignOut();
                }}
              >
                <Icon name="logout" size={18} />
                <span>Sign Out</span>
              </button>
            </div>
          </aside>
        </div>
      )}

      <nav className="mobile-nav" aria-label="Mobile navigation">
        {bottomNavItems.map((item) => (
          <button
            key={item.id}
            type="button"
            className={active === item.id ? "active" : ""}
            onClick={() => setActive(item.id)}
          >
            <span className="mobile-nav-icon">
              <Icon name={item.icon} size={20} />
              {item.id === "requests" && pendingCount > 0 && (
                <b className="mobile-nav-badge">{pendingCount}</b>
              )}
            </span>
            <span>{item.label}</span>
          </button>
        ))}
      </nav>
    </>
  );
}

function FindRide({
  matches,
  pickup,
  dropoff,
  onChangePickup,
  onChangeDropoff,
  travelDate,
  setTravelDate,
  departureTime,
  setDepartureTime,
  acOnly,
  setAcOnly,
  maxDetour,
  setMaxDetour,
  showAllRides,
  setShowAllRides,
  onSearch,
  onRequestRide,
  requestingTripId,
  requestedTripIds,
  loading,
  onOpenPicker,
}: {
  matches: MatchCardOut[];
  pickup: MapLocation;
  dropoff: MapLocation;
  onChangePickup: (loc: MapLocation) => void;
  onChangeDropoff: (loc: MapLocation) => void;
  travelDate: string;
  setTravelDate: (v: string) => void;
  departureTime: string;
  setDepartureTime: (v: string) => void;
  acOnly: boolean;
  setAcOnly: (v: boolean) => void;
  maxDetour: number;
  setMaxDetour: (v: number) => void;
  showAllRides: boolean;
  setShowAllRides: (v: boolean) => void;
  onSearch: () => void;
  onRequestRide: (match: MatchCardOut) => void;
  requestingTripId: string | null;
  requestedTripIds: Set<string>;
  loading: boolean;
  onOpenPicker: (target: "pickup" | "dropoff") => void;
}) {
  const [showFilters, setShowFilters] = useState(false);
  const [sortBy, setSortBy] = useState<"score" | "detour" | "saving">("score");

  const sortedMatches = useMemo(() => {
    return [...matches]
      .filter((m) => {
        if (!showAllRides && m.detour_km > maxDetour) return false;
        if (acOnly && !m.has_ac) return false;
        if (travelDate) {
          const d = new Date(m.departure_at);
          const localDate = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
          if (localDate !== travelDate) return false;
        }
        return true;
      })
      .sort((a, b) => {
        if (sortBy === "detour") return a.detour_km - b.detour_km;
        if (sortBy === "saving") {
          return Number(b.estimated_saving_inr) - Number(a.estimated_saving_inr);
        }
        return b.match_score - a.match_score;
      });
  }, [matches, maxDetour, acOnly, sortBy, travelDate, showAllRides]);

  return (
    <main className="find-page">
      <section className="search-header page">
        <div>
          <p className="eyebrow">SMART ROUTE MATCHING</p>
          <h1>Find your best commute.</h1>
          <p>
            Comparing {haversineRoadKm(pickup, dropoff)} km corridor from{" "}
            {pickup.name} to {dropoff.name}.
          </p>
        </div>
        <div className="search-bar">
          <label>
            <span>FROM</span>
            <div>
              <Icon name="pin" size={17} />
              <LocationSearchInput
                value={pickup}
                onChange={onChangePickup}
                placeholder="Type origin..."
                ariaLabel="From location"
                compact
              />
              <button
                type="button"
                className="cx-map-pick-mini"
                onClick={() => onOpenPicker("pickup")}
              >
                Map
              </button>
            </div>
          </label>
          <label>
            <span>TO</span>
            <div>
              <Icon name="pin" size={17} />
              <LocationSearchInput
                value={dropoff}
                onChange={onChangeDropoff}
                placeholder="Type destination..."
                ariaLabel="To location"
                compact
              />
              <button
                type="button"
                className="cx-map-pick-mini"
                onClick={() => onOpenPicker("dropoff")}
              >
                Map
              </button>
            </div>
          </label>
          <label>
            <span>DATE</span>
            <div>
              <Icon name="calendar" size={17} />
              <input
                type="date"
                value={travelDate}
                onChange={(e) => setTravelDate(e.target.value)}
                aria-label="Travel date"
              />
            </div>
          </label>
          <label>
            <span>DEPARTURE</span>
            <div>
              <Icon name="clock" size={17} />
              <input
                type="time"
                value={departureTime}
                onChange={(e) => setDepartureTime(e.target.value)}
              />
            </div>
          </label>
          <Button onClick={onSearch} disabled={loading}>
            {loading ? "Searching..." : "Find Matches"}
          </Button>
        </div>
      </section>

      <section className="results-layout single">
        <div className="results-list">
          <div className="results-title">
            <div>
              <h2>
                {sortedMatches.length} ride
                {sortedMatches.length === 1 ? " matches" : "s match"} your route
              </h2>
              <p>
                {pickup.name} → {dropoff.name} · best{" "}
                {sortBy === "score"
                  ? "overall fit"
                  : sortBy === "detour"
                    ? "lowest detour"
                    : "savings"}
              </p>
            </div>
            <div className="results-actions">
              <button
                type="button"
                className={`filter-btn ${showAllRides ? "active" : ""}`}
                onClick={() => setShowAllRides(!showAllRides)}
              >
                {showAllRides ? "Showing All Rides" : "Show All Rides"}
              </button>
              <button
                type="button"
                className="filter-btn"
                onClick={() => setShowFilters((s) => !s)}
              >
                Filters{" "}
                <span>
                  {(acOnly ? 1 : 0) + (maxDetour < 5 ? 1 : 0) + (sortBy !== "score" ? 1 : 0)}
                </span>
              </button>
            </div>
          </div>

          {showFilters && (
            <div className="cx-filter-panel">
              <label>
                <span>MAX DETOUR ({maxDetour.toFixed(1)} km)</span>
                <input
                  type="range"
                  min="1"
                  max="10"
                  step="0.5"
                  value={maxDetour}
                  onChange={(e) => setMaxDetour(Number(e.target.value))}
                />
              </label>
              <label>
                <span>SORT BY</span>
                <select
                  value={sortBy}
                  onChange={(e) =>
                    setSortBy(e.target.value as "score" | "detour" | "saving")
                  }
                >
                  <option value="score">Best Match</option>
                  <option value="detour">Lowest Detour</option>
                  <option value="saving">Highest Saving</option>
                </select>
              </label>
              <label>
                <span>CABIN PREFERENCE</span>
                <div style={{ display: "flex", alignItems: "center", gap: "8px", paddingTop: "6px" }}>
                  <input
                    type="checkbox"
                    checked={acOnly}
                    onChange={(e) => setAcOnly(e.target.checked)}
                  />
                  <small style={{ fontSize: "12px", fontWeight: 600 }}>AC vehicles only</small>
                </div>
              </label>
            </div>
          )}

          {sortedMatches.length === 0 ? (
            <div className="cx-empty-matches">
              <p>
                No active rides matched this route or filter. Try expanding your search or browsing all available rides.
              </p>
              <div style={{ display: "flex", gap: "10px", justifyContent: "center", flexWrap: "wrap" }}>
                {!showAllRides && (
                  <Button onClick={() => setShowAllRides(true)}>
                    Show All Available Rides
                  </Button>
                )}
                <Button
                  variant="secondary"
                  onClick={() => {
                    setMaxDetour(5.0);
                    setAcOnly(false);
                    setTravelDate("");
                    setSortBy("score");
                  }}
                >
                  Reset Filters
                </Button>
              </div>
            </div>
          ) : (
            sortedMatches.map((match) => (
              <MatchCard
                key={match.trip_id}
                match={match}
                pickupName={pickup.name}
                dropoffName={dropoff.name}
                onRequest={() => onRequestRide(match)}
                requesting={requestingTripId === match.trip_id}
                requested={requestedTripIds.has(match.trip_id)}
              />
            ))
          )}
        </div>
      </section>
    </main>
  );
}

function Trips({
  trips,
  backendConnected,
  mode,
  openOffer,
  onFindRide,
  onManageRequests,
  onStartTrip,
  onCancelTrip,
  onCancelBooking,
  onLogProgress,
  onCompleteTrip,
  onRefreshTrips,
  onRateTrip,
  onOpenHistory,
}: {
  trips: TripsListResponse | null;
  backendConnected: boolean;
  mode: CommuteMode;
  openOffer: () => void;
  onFindRide: () => void;
  onManageRequests: () => void;
  onOpenHistory: () => void;
  onStartTrip: (tripId: string) => void;
  onCancelTrip: (tripId: string) => void;
  onCancelBooking: (tripId: string, requestId: string) => void;
  onLogProgress: (tripId: string, nextKm: number) => void;
  onCompleteTrip: (tripId: string) => void;
  onRefreshTrips: () => Promise<void>;
  onRateTrip: (trip: TripTimelineItem) => void;
}) {
  const [tab, setTab] = useState<"upcoming" | "active">("upcoming");
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  useEffect(() => {
    if (!backendConnected) return;
    let mounted = true;
    setRefreshing(true);
    onRefreshTrips()
      .catch(() => {})
      .finally(() => {
        if (mounted) setRefreshing(false);
      });
    return () => {
      mounted = false;
    };
  }, [backendConnected, onRefreshTrips]);

  const upcomingList = (trips?.upcoming ?? []).filter(
    (trip) => trip.role === mode
  );
  const activeList = (trips?.active ?? []).filter((trip) => trip.role === mode);
  const visible = tab === "upcoming" ? upcomingList : activeList;

  const toggleDetails = (tripId: string) =>
    setExpandedId((curr) => (curr === tripId ? null : tripId));

  const renderTripRow = (item: TripTimelineItem, idx: number) => {
    const dt = new Date(item.departure_at);
    const timeStr = dt.toLocaleTimeString("en-US", {
      hour: "2-digit",
      minute: "2-digit",
      hour12: true,
    });
    const [clockPart, ampmPart] = timeStr.split(" ");
    const effectiveStatus =
      item.status === "cancelled" || item.status === "completed"
        ? item.status
        : (item.request_status ?? item.status);
    const statusLabel = effectiveStatus.toUpperCase();
    const isCompleted = item.status === "completed";
    const isCancelled = effectiveStatus === "cancelled" || effectiveStatus === "declined";
    const isRequested = effectiveStatus === "requested";
    const priceInr = formatInr(item.total_fare_inr ?? item.fare_inr ?? 50);
    const confirmedPassengers = item.passengers.filter(
      (p) => p.status === "confirmed" || p.status === "completed"
    );
    const isExpanded = expandedId === item.id;

    return (
      <div key={`${item.role}-${item.id}`}>
        <div className="timeline-day">
          <span>
            {dt
              .toLocaleDateString("en-US", {
                weekday: "short",
                day: "numeric",
                month: "short",
              })
              .toUpperCase()}
          </span>
          <i></i>
        </div>
        <article
          className={`trip-row ${idx === 0 && tab === "upcoming" ? "featured" : ""} ${
            isCompleted ? "completed" : ""
          }`}
        >
          <div className="trip-time">
            <strong>{clockPart}</strong>
            <span>{ampmPart}</span>
            <small>{item.role === "driver" ? "Driving" : "Riding"}</small>
          </div>
          <div className="trip-route">
            <div>
              <span></span>
              <i></i>
              <span></span>
            </div>
            <p>
              <strong>{item.pickup_name || item.origin_name}</strong>
              {item.origin_landmark && <small>{item.origin_landmark}</small>}
            </p>
            <Icon name="arrow" />
            <p>
              <strong>{item.dropoff_name || item.destination_name}</strong>
              {item.destination_gate && <small>{item.destination_gate}</small>}
            </p>
          </div>

          {isCompleted ? (
            <div className="completed-impact">
              <span>
                <Icon name="leaf" size={16} />₹
                {formatInr(item.estimated_saving_inr)} saved
              </span>
              <span>{item.estimated_co2_kg} kg CO₂ avoided</span>
            </div>
          ) : (
            <div className="trip-people">
              <div className="avatar-stack">
                {item.driver.profile_picture ? (
                  <img
                    src={item.driver.profile_picture}
                    alt={item.driver.full_name}
                    style={{ width: "28px", height: "28px", borderRadius: "50%", objectFit: "cover" }}
                  />
                ) : (
                  <span>{item.driver.initials}</span>
                )}
                {item.passengers.slice(0, 2).map((p) => (
                  <span key={p.id}>{p.initials}</span>
                ))}
              </div>
              <p>
                <strong>
                  {item.driver.full_name}
                  {item.driver.is_verified ? " ✓" : ""}
                </strong>
                <small>
                  ₹{priceInr} · {item.vehicle_type.toUpperCase()}
                  {item.has_ac ? " · AC" : ""} · {item.available_seats} seat
                  {item.available_seats === 1 ? "" : "s"} left · Published{" "}
                  {formatPublishedAgo(item.created_at)}
                </small>
              </p>
            </div>
          )}

          <div
            className={`trip-status ${isRequested || isCancelled ? "muted" : ""} ${
              isCompleted ? "done" : ""
            }`}
          >
            <span>{statusLabel}</span>
            <strong>
              {isCompleted
                ? `₹${priceInr} · Shared with ${Math.max(1, item.passengers.length)} student(s)`
                : isCancelled
                  ? "No longer active"
                  : item.match_score
                    ? `₹${priceInr} · ${item.match_score}% matched`
                    : isRequested
                      ? `₹${priceInr} · Awaiting response`
                      : `₹${priceInr} · ${item.available_seats} seats open`}
            </strong>
          </div>

          {item.role === "driver" && (item.status === "upcoming" || item.status === "active") ? (
            <div className="trip-actions">
              <Button
                variant="primary"
                onClick={() =>
                  item.status === "upcoming"
                    ? onStartTrip(item.id)
                    : onCompleteTrip(item.id)
                }
              >
                {item.status === "upcoming" ? "Start Ride" : "Complete Ride"}
              </Button>
              <Button variant="secondary" onClick={onManageRequests}>
                Requests
              </Button>
              <button
                type="button"
                className={`round-arrow ${isExpanded ? "open" : ""}`}
                aria-label="Trip details"
                aria-expanded={isExpanded}
                onClick={() => toggleDetails(item.id)}
              >
                <Icon name="chevron" />
              </button>
            </div>
          ) : isCompleted && item.role !== "driver" ? (
            <div className="trip-actions">
              {item.has_feedback ? (
                <span className="verify-badge driver">Rated</span>
              ) : (
                <Button variant="secondary" onClick={() => onRateTrip(item)}>
                  Rate Driver
                </Button>
              )}
              <button
                type="button"
                className={`round-arrow ${isExpanded ? "open" : ""}`}
                aria-label="Trip details"
                aria-expanded={isExpanded}
                onClick={() => toggleDetails(item.id)}
              >
                <Icon name="chevron" />
              </button>
            </div>
          ) : item.role === "passenger" &&
            (item.status === "upcoming" || item.status === "active") ? (
            <div className="trip-actions">
              {item.request_id && (
                <Button
                  variant="secondary"
                  onClick={() => onCancelBooking(item.id, item.request_id!)}
                >
                  Cancel Booking
                </Button>
              )}
              <button
                type="button"
                className={`round-arrow ${isExpanded ? "open" : ""}`}
                aria-label="Trip details"
                aria-expanded={isExpanded}
                onClick={() => toggleDetails(item.id)}
              >
                <Icon name="chevron" />
              </button>
            </div>
          ) : (
            <div className="trip-actions">
              <button
                type="button"
                className={`round-arrow ${isExpanded ? "open" : ""}`}
                aria-label="Trip details"
                aria-expanded={isExpanded}
                onClick={() => toggleDetails(item.id)}
              >
                <Icon name="chevron" />
              </button>
            </div>
          )}
        </article>

        {isExpanded && (
          <div
            className="cx-trip-drawer-bar"
            style={{ flexDirection: "column", alignItems: "stretch", gap: "10px" }}
          >
            <div className="cx-trip-summary">
              <span>
                Route: <strong>{item.pickup_name || item.origin_name}</strong> →{" "}
                <strong>{item.dropoff_name || item.destination_name}</strong> · Fare:{" "}
                <strong>₹{priceInr}</strong> ({item.seats_requested ?? 1}{" "}
                {(item.seats_requested ?? 1) === 1 ? "seat" : "seats"}) · Traveled{" "}
                {(item.distance_traveled_km ?? 0).toFixed(1)} km
              </span>
              {item.role === "driver" && !isCompleted && !isCancelled && (
                <div className="cx-trip-inline-actions">
                  {item.status === "active" && (
                    <Button
                      variant="text"
                      onClick={() =>
                        onLogProgress(
                          item.id,
                          Number(((item.distance_traveled_km ?? 0) + 1.5).toFixed(1))
                        )
                      }
                    >
                      Log 1.5 km
                    </Button>
                  )}
                  <button
                    type="button"
                    className="cx-cancel-trip-btn"
                    onClick={() => onCancelTrip(item.id)}
                  >
                    Cancel Trip
                  </button>
                </div>
              )}
            </div>

            {item.role === "passenger" && (
              <div className="cx-trip-contact">
                <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                  <div className={`avatar ${item.driver.avatar_tone}`} style={{ width: "32px", height: "32px", fontSize: "12px" }}>
                    {item.driver.profile_picture ? (
                      <img
                        src={item.driver.profile_picture}
                        alt={item.driver.full_name}
                        style={{ width: "100%", height: "100%", borderRadius: "50%", objectFit: "cover" }}
                      />
                    ) : (
                      item.driver.initials
                    )}
                  </div>
                  <div>
                    <strong>{item.driver.full_name}</strong>{" "}
                    <span className="verify-badge driver" style={{ fontSize: "11px", padding: "2px 6px" }}>
                      {item.driver.is_verified || item.driver.driver_verification_status === "verified"
                        ? "Verified Driver"
                        : "Unverified"}
                    </span>
                  </div>
                </div>
                {item.driver.phone && (
                  <span>
                    Phone: <strong>{item.driver.phone}</strong>
                  </span>
                )}
                {item.driver.email && (
                  <span>
                    Email: <strong>{item.driver.email}</strong>
                  </span>
                )}
                <span>
                  Vehicle:{" "}
                  <strong>
                    {item.driver.vehicle_label
                      ? `${item.driver.vehicle_label} (${(item.driver.vehicle_type || item.vehicle_type).toUpperCase()})`
                      : item.vehicle_type.toUpperCase()}
                    {item.driver.vehicle_registration ? ` · ${item.driver.vehicle_registration}` : ""}
                    {item.has_ac ? " · AC" : ""}
                  </strong>
                </span>
              </div>
            )}

            {item.role === "driver" && confirmedPassengers.length > 0 && (
              <div
                style={{
                  display: "flex",
                  flexDirection: "column",
                  gap: "6px",
                  padding: "10px 12px",
                  borderRadius: "10px",
                  background: "rgba(22, 163, 74, 0.06)",
                  fontSize: "13px",
                }}
              >
                <strong>Confirmed Passengers ({confirmedPassengers.length}):</strong>
                {confirmedPassengers.map((p) => (
                  <div key={p.id} style={{ display: "flex", flexWrap: "wrap", gap: "12px", alignItems: "center" }}>
                    <span>
                      <strong>{p.full_name}</strong> ({p.seats_requested ?? 1}{" "}
                      {(p.seats_requested ?? 1) === 1 ? "seat" : "seats"})
                    </span>
                    {p.pickup_name && <span>Pickup: {p.pickup_name}</span>}
                    <span>
                      Phone: <strong>{p.phone || "Not provided"}</strong>
                    </span>
                    <span>
                      Email: <strong>{p.email || "Not provided"}</strong>
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    );
  };

  return (
    <main className="page trips-page">
      <div className="page-heading">
        <div>
          <p className="eyebrow">MY TRIPS · {mode === "driver" ? "DRIVER" : "PASSENGER"}</p>
          <h1>{mode === "driver" ? "Rides you're driving." : "Your booked rides."}</h1>
          <p>
            {mode === "driver"
              ? "Upcoming and active trips you drive. Past trips live in History."
              : "Upcoming and active rides you booked. Past rides live in History."}
          </p>
        </div>
        <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
          <Button variant="secondary" onClick={onOpenHistory}>History</Button>
          <Button
            variant="secondary"
            disabled={refreshing}
            onClick={() => {
              setRefreshing(true);
              void onRefreshTrips().finally(() => setRefreshing(false));
            }}
          >
            {refreshing ? "Refreshing..." : "Refresh"}
          </Button>
          {mode === "driver" ? (
            <Button icon="plus" onClick={openOffer}>
              Offer a Ride
            </Button>
          ) : (
            <Button icon="search" onClick={onFindRide}>
              Find a Ride
            </Button>
          )}
        </div>
      </div>
      <div className="tabs">
        <button
          type="button"
          className={tab === "upcoming" ? "active" : ""}
          onClick={() => setTab("upcoming")}
        >
          Upcoming <span>{upcomingList.length}</span>
        </button>
        <button
          type="button"
          className={tab === "active" ? "active" : ""}
          onClick={() => setTab("active")}
        >
          Active <span>{activeList.length}</span>
        </button>
      </div>

      <section className="timeline">
        {visible.length === 0 ? (
          <div className="cx-empty-matches">
            <p>
              No {tab} {mode === "driver" ? "rides you're driving" : "booked rides"} right now.
            </p>
            {mode === "driver" ? (
              <Button onClick={openOffer}>Offer a Ride</Button>
            ) : (
              <Button onClick={onFindRide}>Find a Ride</Button>
            )}
          </div>
        ) : (
          visible.map((item, idx) => renderTripRow(item, idx))
        )}
      </section>
    </main>
  );
}

function computeOfflinePricingQuote(
  pickup: MapLocation,
  dropoff: MapLocation,
  vehicleType: "car" | "bike",
  hasAc: boolean,
  terrainOverride: TerrainType | null,
  weatherOverride: WeatherCondition | null
): PricingBreakdownOut {
  const terrainMultMap: Record<TerrainType, number> = {
    plain: 1.0,
    semi_hilly: 1.15,
    hilly: 1.3,
    steep_mountain: 1.45,
  };
  const weatherMultMap: Record<WeatherCondition, number> = {
    clear: 1.0,
    cloudy: 1.05,
    fog: 1.2,
    rain: 1.25,
    heavy_rain: 1.4,
  };
  const midLat = (pickup.lat + dropoff.lat) / 2;
  const midLng = (pickup.lng + dropoff.lng) / 2;
  const detectedTerrain: TerrainType =
    terrainOverride ??
    (midLat >= 32.115 && midLng >= 76.46
      ? "hilly"
      : midLat >= 32.0 && midLng >= 76.1
        ? "semi_hilly"
        : "plain");
  const weather: WeatherCondition = weatherOverride ?? "clear";
  const rawDist = haversineRoadKm(pickup, dropoff);
  const distanceKm = Math.max(2.0, Number((rawDist * (detectedTerrain === "plain" ? 1.15 : 1.25)).toFixed(1)));
  const distanceTier = distanceKm <= 5 ? "short" : distanceKm <= 20 ? "medium" : "long";
  const baseFare = vehicleType === "bike" ? 10 : 20;
  const perKmRate =
    vehicleType === "bike"
      ? distanceTier === "short"
        ? 7
        : distanceTier === "medium"
          ? 6
          : 5.25
      : distanceTier === "short"
        ? 10
        : distanceTier === "medium"
          ? 8.5
          : 7.25;
  const acSurcharge = vehicleType === "car" && hasAc ? Number((distanceKm * 1.0).toFixed(2)) : 0;
  const rawTotal =
    (baseFare + distanceKm * perKmRate + acSurcharge) *
    terrainMultMap[detectedTerrain] *
    weatherMultMap[weather];
  const minFloor = vehicleType === "bike" ? 15 : 25;
  const round5 = (n: number, minVal: number) => Math.max(minVal, Math.round(n / 5) * 5);
  const rec = round5(rawTotal, minFloor);
  return {
    vehicle_type: vehicleType,
    distance_km: distanceKm,
    distance_tier: distanceTier,
    base_fare_inr: baseFare,
    per_km_rate_inr: perKmRate,
    ac_surcharge_inr: acSurcharge,
    terrain_type: detectedTerrain,
    terrain_multiplier: terrainMultMap[detectedTerrain],
    weather_condition: weather,
    weather_multiplier: weatherMultMap[weather],
    weather_source: weatherOverride ? "selected" : "fallback",
    recommended_fare_inr: rec,
    min_allowed_fare_inr: round5(rec * 0.8, 10),
    max_allowed_fare_inr: round5(rec * 1.2, rec),
    formula_summary: `${vehicleType.toUpperCase()}: Rs ${baseFare} base + ${distanceKm} km x Rs ${perKmRate}/km x ${terrainMultMap[detectedTerrain]} (${detectedTerrain}) x ${weatherMultMap[weather]} (${weather})`,
  };
}

function OfferDrawer({
  close,
  user,
  backendConnected,
  onGoVerify,
  pickup,
  dropoff,
  onChangePickup,
  onChangeDropoff,
  onPublish,
}: {
  close: () => void;
  user: UserOut;
  backendConnected: boolean;
  onGoVerify: () => void;
  pickup: MapLocation;
  dropoff: MapLocation;
  onChangePickup: (loc: MapLocation) => void;
  onChangeDropoff: (loc: MapLocation) => void;
  onPublish: (payload: {
    origin_name: string;
    origin_landmark: string;
    origin_lat?: number;
    origin_lng?: number;
    destination_name: string;
    destination_gate: string;
    dest_lat?: number;
    dest_lng?: number;
    departure_at: string;
    vehicle_type: "car" | "bike";
    total_seats: number;
    max_detour_km: number;
    pickup_flexibility_min: number;
    has_ac: boolean;
    terrain_override?: TerrainType | null;
    weather_override?: WeatherCondition | null;
    fare_inr: number;
  }) => Promise<void>;
}) {
  const [step, setStep] = useState(1);
  const [dateStr, setDateStr] = useState(() =>
    new Date().toISOString().slice(0, 10)
  );
  const [timeStr, setTimeStr] = useState("08:00");
  const [vehicleType, setVehicleType] = useState<"car" | "bike">("car");
  const [seats, setSeats] = useState(2);
  const [terrainOverride, setTerrainOverride] = useState<TerrainType | null>(null);
  const [weatherOverride, setWeatherOverride] = useState<WeatherCondition | null>(null);
  const [quote, setQuote] = useState<PricingBreakdownOut>(() =>
    computeOfflinePricingQuote(pickup, dropoff, "car", true, null, null)
  );
  const [fareInr, setFareInr] = useState(() =>
    Number(computeOfflinePricingQuote(pickup, dropoff, "car", true, null, null).recommended_fare_inr)
  );
  const [maxDetour, setMaxDetour] = useState(2);
  const [flexibility, setFlexibility] = useState(10);
  const [hasAc, setHasAc] = useState(true);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    let activeReq = true;
    const offline = computeOfflinePricingQuote(
      pickup,
      dropoff,
      vehicleType,
      hasAc,
      terrainOverride,
      weatherOverride
    );
    if (!backendConnected) {
      setQuote(offline);
      setFareInr(Number(offline.recommended_fare_inr));
      return;
    }
    api
      .getPricingQuote({
        origin_lat: pickup.lat,
        origin_lng: pickup.lng,
        dest_lat: dropoff.lat,
        dest_lng: dropoff.lng,
        vehicle_type: vehicleType,
        has_ac: vehicleType === "car" ? hasAc : false,
        terrain_override: terrainOverride,
        weather_override: weatherOverride,
      })
      .then((res) => {
        if (!activeReq) return;
        setQuote(res);
        setFareInr(Number(res.recommended_fare_inr));
      })
      .catch(() => {
        if (!activeReq) return;
        setQuote(offline);
        setFareInr(Number(offline.recommended_fare_inr));
      });
    return () => {
      activeReq = false;
    };
  }, [backendConnected, pickup, dropoff, vehicleType, hasAc, terrainOverride, weatherOverride]);

  const handleVehicleSelect = (type: "car" | "bike") => {
    setVehicleType(type);
    if (type === "bike") {
      setSeats(1);
      setHasAc(false);
    } else if (seats < 1 || seats > 4) {
      setSeats(2);
    }
  };

  const handlePublish = async () => {
    setSubmitting(true);
    try {
      const departureIso = new Date(`${dateStr}T${timeStr}:00`).toISOString();
      await onPublish({
        origin_name: pickup.name,
        origin_landmark: pickup.subtitle,
        origin_lat: pickup.lat,
        origin_lng: pickup.lng,
        destination_name: dropoff.name,
        destination_gate: dropoff.subtitle,
        dest_lat: dropoff.lat,
        dest_lng: dropoff.lng,
        departure_at: departureIso,
        vehicle_type: vehicleType,
        total_seats: seats,
        max_detour_km: maxDetour,
        pickup_flexibility_min: flexibility,
        has_ac: hasAc,
        terrain_override: terrainOverride,
        weather_override: weatherOverride,
        fare_inr: fareInr,
      });
    } finally {
      setSubmitting(false);
    }
  };

  const maxAllowedSeats = vehicleType === "bike" ? 1 : 4;
  const minFare = Number(quote.min_allowed_fare_inr);
  const maxFare = Number(quote.max_allowed_fare_inr);
  const walletBalance = Number(user.wallet_balance_inr ?? 0);
  const needsSecurityDeposit = backendConnected && walletBalance < 200;

  return (
    <div className="overlay" onMouseDown={close}>
      <aside className="drawer" onMouseDown={(e) => e.stopPropagation()}>
        <div className="drawer-head">
          <div>
            <span>OFFER A RIDE</span>
            <strong>Register your commute</strong>
          </div>
          <button
            type="button"
            className="icon-btn"
            onClick={close}
            aria-label="Close drawer"
          >
            <Icon name="close" />
          </button>
        </div>
        <div className="stepper">
          {["Route", "Vehicle", "Preferences", "Review"].map((label, i) => (
            <div className={step >= i + 1 ? "active" : ""} key={label}>
              <span>{step > i + 1 ? "✓" : i + 1}</span>
              <small>{label}</small>
            </div>
          ))}
        </div>

        <div className="drawer-body">
          {step === 1 && (
            <>
              <p className="eyebrow">STEP 1 — ROUTE</p>
              <h2>Where are you driving?</h2>
              <div className="form-grid">
                <label>
                  <span>PICKUP</span>
                  <div>
                    <Icon name="pin" />
                    <LocationSearchInput
                      value={pickup}
                      onChange={onChangePickup}
                      placeholder="Type pickup..."
                      ariaLabel="Offer pickup"
                      compact
                    />
                  </div>
                </label>
                <label>
                  <span>DESTINATION</span>
                  <div>
                    <Icon name="pin" />
                    <LocationSearchInput
                      value={dropoff}
                      onChange={onChangeDropoff}
                      placeholder="Type destination..."
                      ariaLabel="Offer destination"
                      compact
                    />
                  </div>
                </label>
                <label>
                  <span>DATE</span>
                  <div>
                    <Icon name="calendar" />
                    <input
                      type="date"
                      value={dateStr}
                      onChange={(e) => setDateStr(e.target.value)}
                    />
                  </div>
                </label>
                <label>
                  <span>DEPARTURE</span>
                  <div>
                    <Icon name="clock" />
                    <input
                      type="time"
                      value={timeStr}
                      onChange={(e) => setTimeStr(e.target.value)}
                    />
                  </div>
                </label>
              </div>
              <div className="drawer-map-box">
                <CampusMap
                  pickup={pickup}
                  dropoff={dropoff}
                  onChangePickup={onChangePickup}
                  onChangeDropoff={onChangeDropoff}
                  interactive
                  compact
                />
              </div>
            </>
          )}

          {step === 2 && (
            <>
              <p className="eyebrow">STEP 2 — VEHICLE</p>
              <h2>Tell us about your capacity.</h2>
              <div className="vehicle-choice">
                <button
                  type="button"
                  className={vehicleType === "car" ? "active" : ""}
                  onClick={() => handleVehicleSelect("car")}
                >
                  <Icon name="car" size={28} />
                  <strong>Car</strong>
                  <span>Up to 4 seats</span>
                </button>
                <button
                  type="button"
                  className={vehicleType === "bike" ? "active" : ""}
                  onClick={() => handleVehicleSelect("bike")}
                >
                  <Icon name="route" size={28} />
                  <strong>Bike</strong>
                  <span>1 passenger</span>
                </button>
              </div>
              <div className="seat-control">
                <div>
                  <span>AVAILABLE SEATS</span>
                  <strong>How many students can join?</strong>
                </div>
                <div>
                  <button
                    type="button"
                    onClick={() => setSeats((s) => Math.max(1, s - 1))}
                    aria-label="Decrease seats"
                  >
                    −
                  </button>
                  <strong>{seats}</strong>
                  <button
                    type="button"
                    onClick={() =>
                      setSeats((s) => Math.min(maxAllowedSeats, s + 1))
                    }
                    aria-label="Increase seats"
                  >
                    +
                  </button>
                </div>
              </div>
              <div className="seat-map">
                <span>
                  <i>D</i>Driver
                </span>
                {Array.from({ length: maxAllowedSeats }).map((_, idx) => (
                  <span key={idx} className={idx < seats ? "filled" : ""}>
                    <i></i>
                    {idx < seats ? "Open Seat" : "Reserved"}
                  </span>
                ))}
              </div>
              <div className="pricing-quote-card">
                <div className="pricing-quote-head">
                  <div>
                    <span className="eyebrow">DYNAMIC ROUTE PRICING</span>
                    <strong>
                      {quote.distance_km} km ({quote.distance_tier}) · Recommended Rs{" "}
                      {Number(quote.recommended_fare_inr)}/seat
                    </strong>
                    <small>{quote.formula_summary}</small>
                  </div>
                </div>
                <div className="pricing-selectors">
                  <label>
                    <span>TERRAIN</span>
                    <select
                      value={terrainOverride ?? ""}
                      onChange={(e) =>
                        setTerrainOverride(
                          (e.target.value || null) as TerrainType | null
                        )
                      }
                    >
                      <option value="">Auto ({quote.terrain_type.replace("_", " ")})</option>
                      <option value="plain">Plain (1.00x)</option>
                      <option value="semi_hilly">Semi-Hilly (1.15x)</option>
                      <option value="hilly">Hilly (1.30x)</option>
                      <option value="steep_mountain">Steep Mountain (1.45x)</option>
                    </select>
                  </label>
                  <label>
                    <span>WEATHER</span>
                    <select
                      value={weatherOverride ?? ""}
                      onChange={(e) =>
                        setWeatherOverride(
                          (e.target.value || null) as WeatherCondition | null
                        )
                      }
                    >
                      <option value="">
                        Auto ({quote.weather_condition.replace("_", " ")}, {quote.weather_source})
                      </option>
                      <option value="clear">Clear (1.00x)</option>
                      <option value="cloudy">Cloudy (1.05x)</option>
                      <option value="fog">Fog (1.20x)</option>
                      <option value="rain">Rain (1.25x)</option>
                      <option value="heavy_rain">Heavy Rain (1.40x)</option>
                    </select>
                  </label>
                </div>
              </div>
              <div className="fare-input-box">
                <div>
                  <span>
                    RIDE FARE PER SEAT (₹{minFare} – ₹{maxFare})
                  </span>
                  <small>Adjustable within +/-20% of dynamic rate (no hidden fees)</small>
                </div>
                <div className="fare-input-control">
                  <span>₹</span>
                  <input
                    type="number"
                    min={minFare}
                    max={maxFare}
                    step={5}
                    value={fareInr}
                    onChange={(e) =>
                      setFareInr(Math.min(maxFare, Math.max(minFare, Number(e.target.value))))
                    }
                    aria-label="Ride fare per seat in rupees"
                  />
                </div>
              </div>
            </>
          )}

          {step === 3 && (
            <>
              <p className="eyebrow">STEP 3 — PREFERENCES</p>
              <h2>Set your ride preferences.</h2>
              <div className="preference-list">
                <div>
                  <span>
                    <b>Maximum detour</b>
                    <small>How far can you divert for pickup?</small>
                  </span>
                  <strong>{maxDetour} km</strong>
                </div>
                <input
                  type="range"
                  min="0"
                  max="5"
                  step="0.5"
                  value={maxDetour}
                  onChange={(e) => setMaxDetour(Number(e.target.value))}
                />
                <div>
                  <span>
                    <b>Pickup flexibility</b>
                    <small>Wait time around departure</small>
                  </span>
                  <strong>{flexibility} min</strong>
                </div>
                <input
                  type="range"
                  min="0"
                  max="30"
                  step="5"
                  value={flexibility}
                  onChange={(e) => setFlexibility(Number(e.target.value))}
                />
                {vehicleType === "car" && (
                  <div>
                    <span>
                      <b>Air conditioning</b>
                      <small>Available during the ride</small>
                    </span>
                    <button
                      type="button"
                      aria-label="Toggle air conditioning"
                      className={`toggle ${hasAc ? "active" : ""}`}
                      onClick={() => setHasAc((v) => !v)}
                    >
                      <i></i>
                    </button>
                  </div>
                )}
              </div>
            </>
          )}

          {step === 4 && (
            <>
              <p className="eyebrow">STEP 4 — REVIEW</p>
              <h2>Your trip is ready to share.</h2>
              <div className="review-route">
                <div className="drawer-map-box flush">
                  <CampusMap
                    pickup={pickup}
                    dropoff={dropoff}
                    interactive={false}
                    compact
                  />
                </div>
                <div>
                  <span>
                    <small>ROUTE</small>
                    <strong>
                      {pickup.name} → {dropoff.name}
                    </strong>
                  </span>
                  <span>
                    <small>DEPARTURE</small>
                    <strong>
                      {dateStr} · {formatTime24To12(timeStr)}
                    </strong>
                  </span>
                  <span>
                    <small>CAPACITY</small>
                    <strong>
                      {seats} {seats === 1 ? "seat" : "seats"} · ₹{fareInr}/seat
                    </strong>
                  </span>
                </div>
              </div>
              <div className="review-impact">
                <Icon name="leaf" />
                <span>
                  <strong>₹{seats * 42} potential passenger savings</strong>
                  <small>
                    Dynamic pricing: {quote.formula_summary}. Estimated {(seats * 2.4).toFixed(1)} kg
                    CO₂ avoided.
                  </small>
                </span>
              </div>
              {needsSecurityDeposit && (
                <div className="wallet-lock-banner">
                  <div>
                    <strong>Security Wallet Deposit Required (Rs 200 min)</strong>
                    <small>
                      Current balance: Rs {walletBalance.toFixed(2)}. Top up your Driver Security
                      Wallet before publishing rides.
                    </small>
                  </div>
                  <Button
                    variant="secondary"
                    onClick={() => {
                      close();
                      onGoVerify();
                    }}
                  >
                    Open Wallet
                  </Button>
                </div>
              )}
            </>
          )}
        </div>

        <div className="drawer-footer">
          {step > 1 ? (
            <Button variant="text" onClick={() => setStep(step - 1)}>
              Back
            </Button>
          ) : (
            <span></span>
          )}
          <Button
            icon={step < 4 ? "arrow" : undefined}
            disabled={submitting}
            onClick={() =>
              step < 4 ? setStep(step + 1) : void handlePublish()
            }
          >
            {step < 4 ? "Continue" : submitting ? "Publishing..." : "Publish Trip"}
          </Button>
        </div>
      </aside>
    </div>
  );
}

function RebalanceModal({
  close,
  events,
  onAccept,
}: {
  close: () => void;
  events: RebalanceEventOut[];
  onAccept: (eventId: string, selectedTripId: string) => Promise<void>;
}) {
  const [acceptingId, setAcceptingId] = useState<string | null>(null);
  const [completedEvent, setCompletedEvent] =
    useState<RebalanceEventOut | null>(null);

  const pendingEvent =
    events.find((e) => e.status === "pending") ?? events[0] ?? null;

  const handleSelect = async (tripId: string) => {
    if (!pendingEvent) return;
    setAcceptingId(tripId);
    try {
      await onAccept(pendingEvent.id, tripId);
      const selected = pendingEvent.candidates.find(
        (c) => c.trip_id === tripId
      );
      setCompletedEvent({
        ...pendingEvent,
        selected_trip_id: tripId,
        reassigned_passengers: pendingEvent.reassigned_passengers + 1,
        status: "reassigned",
        candidates: selected ? [selected] : pendingEvent.candidates,
      });
    } finally {
      setAcceptingId(null);
    }
  };

  return (
    <div className="overlay rebalance-overlay" onMouseDown={close}>
      <section
        className="rebalance-modal"
        onMouseDown={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          className="icon-btn close-modal"
          onClick={close}
          aria-label="Close modal"
        >
          <Icon name="close" />
        </button>

        {!pendingEvent ? (
          <div className="success-state">
            <span className="success-icon">
              <Icon name="shield" size={34} />
            </span>
            <p className="eyebrow">ALL CAUGHT UP</p>
            <h2>No active trip disruptions.</h2>
            <p>
              If a driver cancels an upcoming commute, CommuteX will
              automatically find alternate seats here.
            </p>
            <Button onClick={close}>Back to Dashboard</Button>
          </div>
        ) : completedEvent || pendingEvent.status === "reassigned" ? (
          (() => {
            const shown = completedEvent ?? pendingEvent;
            const chosen =
              shown.candidates.find(
                (c) => c.trip_id === shown.selected_trip_id
              ) ?? shown.candidates[0];
            return (
              <div className="success-state">
                <span className="success-icon">
                  <Icon name="shield" size={34} />
                </span>
                <p className="eyebrow">TRIP SUCCESSFULLY REBALANCED</p>
                <h2>
                  You’re riding with{" "}
                  {chosen?.driver_name.split(" ")[0] ?? "your new driver"}.
                </h2>
                <p>
                  Your new trip departs at{" "}
                  {chosen?.departure_label ?? "08:05 AM"} with only a{" "}
                  {chosen?.detour_km ?? 1.0} km detour.
                </p>
                <div>
                  <span>
                    <strong>
                      {shown.reassigned_passengers} /{" "}
                      {shown.total_affected_passengers}
                    </strong>
                    <small>passengers reassigned</small>
                  </span>
                  <span>
                    <strong>{chosen?.match_score ?? 92}%</strong>
                    <small>new match score</small>
                  </span>
                </div>
                <Button onClick={close}>View Updated Trip</Button>
              </div>
            );
          })()
        ) : (
          <>
            <div className="disruption-label">
              <span>
                <Icon name="route" />
              </span>
              <div>
                <small>TRIP DISRUPTION</small>
                <strong>Your driver cancelled</strong>
              </div>
            </div>
            <h2>We’re rebalancing your commute.</h2>
            <p className="modal-sub">
              CommuteX found {pendingEvent.candidates.length} active trip
              {pendingEvent.candidates.length === 1 ? "" : "s"} with available
              capacity along your route.
            </p>
            <div className="rebalance-flow">
              {[
                "Cancelled trip",
                "Recalculate",
                "Find capacity",
                "Reassign",
              ].map((x, i) => (
                <div
                  className={i === 0 ? "warning" : i < 3 ? "active" : ""}
                  key={x}
                >
                  <span>{i === 0 ? "!" : i + 1}</span>
                  <small>{x}</small>
                  {i < 3 && <Icon name="arrow" size={15} />}
                </div>
              ))}
            </div>
            <div className="alternate-list">
              {pendingEvent.candidates.map((cand, idx) => (
                <article key={cand.trip_id}>
                  <div className={`avatar ${cand.avatar_tone}`}>
                    {cand.driver_initials}
                  </div>
                  <div>
                    <strong>{cand.driver_name.split(" ")[0]}’s Car</strong>
                    <span>
                      {cand.departure_label} · {cand.available_seats} seat
                      {cand.available_seats === 1 ? "" : "s"}
                    </span>
                  </div>
                  <MatchRing value={cand.match_score} small />
                  <span className="detour">
                    {cand.detour_km} km<small>detour</small>
                  </span>
                  <Button
                    variant={idx === 0 ? "primary" : "secondary"}
                    disabled={acceptingId === cand.trip_id}
                    onClick={() => void handleSelect(cand.trip_id)}
                  >
                    {acceptingId === cand.trip_id ? "Assigning..." : "Accept"}
                  </Button>
                </article>
              ))}
            </div>
            <p className="safe-note">
              <Icon name="shield" size={17} /> Your original payment and
              preferences will transfer automatically.
            </p>
          </>
        )}
      </section>
    </div>
  );
}

function Profile({
  user,
  onUpdate,
  onSignOut,
}: {
  user: UserOut;
  onUpdate: (payload: {
    full_name: string;
    home_area: string;
    campus_name: string;
  }) => Promise<void>;
  onSignOut: () => void;
}) {
  const [editing, setEditing] = useState(false);
  const [fullName, setFullName] = useState(user.full_name);
  const [homeArea, setHomeArea] = useState(user.home_area);
  const [campusName, setCampusName] = useState(user.campus_name);
  const [saving, setSaving] = useState(false);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await onUpdate({
        full_name: fullName,
        home_area: homeArea,
        campus_name: campusName,
      });
      setEditing(false);
    } finally {
      setSaving(false);
    }
  };

  return (
    <main className="page profile-page">
      <div className="empty-state">
        <span>
          <Icon name="user" size={32} />
        </span>
        <h1>{user.full_name}</h1>
        <p>
          Verified {user.campus_name.replace(" Campus", "")} student ·{" "}
          {user.home_area}
        </p>

        {editing ? (
          <form
            onSubmit={handleSave}
            style={{
              display: "grid",
              gap: "10px",
              maxWidth: "320px",
              margin: "16px auto 0",
              textAlign: "left",
            }}
          >
            <label style={{ fontSize: "12px" }}>
              FULL NAME
              <input
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                style={{
                  width: "100%",
                  padding: "8px",
                  border: "1px solid #d4ddd7",
                  borderRadius: "8px",
                  marginTop: "4px",
                }}
              />
            </label>
            <label style={{ fontSize: "12px" }}>
              HOME AREA
              <input
                value={homeArea}
                onChange={(e) => setHomeArea(e.target.value)}
                style={{
                  width: "100%",
                  padding: "8px",
                  border: "1px solid #d4ddd7",
                  borderRadius: "8px",
                  marginTop: "4px",
                }}
              />
            </label>
            <label style={{ fontSize: "12px" }}>
              CAMPUS
              <input
                value={campusName}
                onChange={(e) => setCampusName(e.target.value)}
                style={{
                  width: "100%",
                  padding: "8px",
                  border: "1px solid #d4ddd7",
                  borderRadius: "8px",
                  marginTop: "4px",
                }}
              />
            </label>
            <div
              style={{
                display: "flex",
                gap: "8px",
                justifyContent: "center",
                marginTop: "6px",
              }}
            >
              <Button type="submit" disabled={saving}>
                {saving ? "Saving..." : "Save Profile"}
              </Button>
              <Button variant="secondary" onClick={() => setEditing(false)}>
                Cancel
              </Button>
            </div>
          </form>
        ) : (
          <div
            style={{
              display: "flex",
              gap: "10px",
              justifyContent: "center",
              flexWrap: "wrap",
            }}
          >
            <Button onClick={() => setEditing(true)}>Manage Profile</Button>
            <Button variant="secondary" onClick={onSignOut}>
              Sign Out
            </Button>
          </div>
        )}
      </div>
    </main>
  );
}

export default function App() {
  const [user, setUser] = useState<UserOut | null>(
    PREVIEW_BYPASS ? PREVIEW_USER : null
  );
  const [backendConnected, setBackendConnected] = useState(!PREVIEW_BYPASS);
  const [authChecking, setAuthChecking] = useState(
    () => !PREVIEW_BYPASS && Boolean(getStoredToken())
  );
  const [active, setActive] = useState(() => (isAdminPath() ? "admin" : "home"));
  const [commuteMode, setCommuteMode] = useState<CommuteMode>(() => {
    if (typeof window === "undefined") return "passenger";
    return window.localStorage.getItem(COMMUTE_MODE_KEY) === "driver"
      ? "driver"
      : "passenger";
  });
  useEffect(() => {
    try {
      window.localStorage.setItem(COMMUTE_MODE_KEY, commuteMode);
    } catch {
      // Ignore storage failures (private mode); mode still works for this session.
    }
  }, [commuteMode]);
  const [profileSection, setProfileSection] = useState<ProfileSection>("personal");
  const [offerOpen, setOfferOpen] = useState(false);
  const [verifyPopupOpen, setVerifyPopupOpen] = useState(false);
  const [bookingMatch, setBookingMatch] = useState<MatchCardOut | null>(null);
  const [pickerTarget, setPickerTarget] = useState<"pickup" | "dropoff" | null>(
    null
  );
  const [liveRequest, setLiveRequest] = useState<LiveRideRequest | null>(() => {
    if (typeof window === "undefined") return null;
    try {
      const raw = window.localStorage.getItem(LIVE_REQUEST_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw) as LiveRideRequest;
      if (!parsed || typeof parsed.driversNotified !== "number") return null;
      // Expire stale broadcasts so an old request never looks live.
      if (Date.now() - Number(parsed.createdAt) > 2 * 60 * 60 * 1000) {
        window.localStorage.removeItem(LIVE_REQUEST_KEY);
        return null;
      }
      return parsed;
    } catch {
      return null;
    }
  });

  useEffect(() => {
    try {
      if (liveRequest) {
        window.localStorage.setItem(
          LIVE_REQUEST_KEY,
          JSON.stringify(liveRequest)
        );
      } else {
        window.localStorage.removeItem(LIVE_REQUEST_KEY);
      }
    } catch {
      // Ignore storage failures; the request still works this session.
    }
  }, [liveRequest]);

  // Simulate nearby drivers opening the request so the passenger sees live progress.
  useEffect(() => {
    if (!liveRequest || liveRequest.status !== "searching") return;
    const timer = window.setInterval(() => {
      setLiveRequest((prev) => {
        if (!prev) return prev;
        if (prev.viewedBy >= prev.driversNotified) {
          return { ...prev, status: "responses" };
        }
        const viewedBy = prev.viewedBy + 1;
        const interested = Math.min(
          viewedBy,
          prev.interested + (viewedBy % 2 === 0 ? 1 : 0)
        );
        return {
          ...prev,
          viewedBy,
          interested,
          status: viewedBy >= prev.driversNotified ? "responses" : "searching",
        };
      });
    }, 3500);
    return () => window.clearInterval(timer);
  }, [liveRequest?.id, liveRequest?.status]);

  const [rebalanceOpen, setRebalanceOpen] = useState(false);
  const [feedbackTrip, setFeedbackTrip] = useState<TripTimelineItem | null>(null);
  const [confirmAction, setConfirmAction] = useState<{
    title: string;
    message: string;
    confirmLabel: string;
    danger?: boolean;
    onConfirm: () => Promise<void> | void;
  } | null>(null);
  const [confirmBusy, setConfirmBusy] = useState(false);
  const [toast, setToast] = useState("");
  const isAdmin = isAdminUser(user);

  const [dashboard, setDashboard] = useState<HomeDashboardOut | null>(null);
  const [matches, setMatches] = useState<MatchCardOut[]>(() =>
    OFFLINE_PREVIEW_ALLOWED || PREVIEW_BYPASS ? PREVIEW_MATCHES : []
  );
  const [trips, setTrips] = useState<TripsListResponse | null>(() =>
    OFFLINE_PREVIEW_ALLOWED || PREVIEW_BYPASS ? PREVIEW_TRIPS : null
  );
  const [rebalanceEvents, setRebalanceEvents] = useState<RebalanceEventOut[]>(() =>
    OFFLINE_PREVIEW_ALLOWED || PREVIEW_BYPASS ? PREVIEW_REBALANCE_EVENTS : []
  );

  const [offeredRides, setOfferedRides] = useState<OfferedRide[]>(() =>
    OFFLINE_PREVIEW_ALLOWED || PREVIEW_BYPASS ? INITIAL_OFFERED_RIDES : []
  );
  const [rideRequests, setRideRequests] = useState<RideRequest[]>(() =>
    OFFLINE_PREVIEW_ALLOWED || PREVIEW_BYPASS ? INITIAL_RIDE_REQUESTS : []
  );
  const [pausedRideIds, setPausedRideIds] = useState<Set<string>>(new Set());
  const pausedRideIdsRef = useRef(pausedRideIds);
  useEffect(() => {
    pausedRideIdsRef.current = pausedRideIds;
  }, [pausedRideIds]);

  const [pickup, setPickup] = useState<MapLocation>(PRESET_STOPS[0]);
  const [dropoff, setDropoff] = useState<MapLocation>(PRESET_STOPS[4]);
  const [searchDate, setSearchDate] = useState("");
  const [searchTime, setSearchTime] = useState("08:00");
  const [acOnly, setAcOnly] = useState(false);
  const [maxDetour, setMaxDetour] = useState(5.0);
  const [showAllRides, setShowAllRides] = useState(false);
  const [searchLoading, setSearchLoading] = useState(false);
  const [requestingTripId, setRequestingTripId] = useState<string | null>(null);
  const [optimisticRequestedIds, setOptimisticRequestedIds] = useState<Set<string>>(
    new Set()
  );

  const requestedTripIds = useMemo(() => {
    const ids = new Set(optimisticRequestedIds);
    const allTrips = [...(trips?.upcoming ?? []), ...(trips?.active ?? [])];
    for (const t of allTrips) {
      if (
        t.role === "passenger" &&
        (t.request_status === "requested" || t.request_status === "confirmed")
      ) {
        ids.add(t.id);
      }
    }
    return ids;
  }, [optimisticRequestedIds, trips]);

  const toastTimerRef = useRef<number | null>(null);
  const notify = useCallback((text: string) => {
    setToast(text);
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => setToast(""), 3200);
  }, []);

  const refreshMatches = useCallback(
    async (
      originLoc = pickup,
      destLoc = dropoff,
      dateVal = searchDate,
      timeVal = searchTime,
      detourVal = maxDetour,
      acVal = acOnly,
      allVal = showAllRides
    ) => {
      if (!backendConnected) {
        notify(`Updated matches for ${originLoc.name} → ${destLoc.name}`);
        return;
      }
      setSearchLoading(true);
      try {
        const departureAt = dateVal
          ? new Date(`${dateVal}T${timeVal || "08:00"}:00`).toISOString()
          : undefined;
        const data = await api.searchMatches({
          origin: originLoc.name,
          destination: destLoc.name,
          originLat: originLoc.lat,
          originLng: originLoc.lng,
          destLat: destLoc.lat,
          destLng: destLoc.lng,
          departureAt,
          maxDetourKm: detourVal,
          acOnly: acVal,
          showAll: allVal,
        });
        setMatches(data);
      } catch (err) {
        notify(err instanceof Error ? err.message : "Could not load matches");
      } finally {
        setSearchLoading(false);
      }
    },
    [backendConnected, pickup, dropoff, searchDate, searchTime, maxDetour, acOnly, showAllRides]
  );

  const hydrateWorkspace = useCallback(
    async (loggedInUser: UserOut) => {
      const origin =
        loggedInUser.commute_preference?.default_origin ??
        loggedInUser.home_area;
      const dest =
        loggedInUser.commute_preference?.default_destination ??
        loggedInUser.campus_name;

      const [dashRes, matchesRes, tripsRes, incRes, rebRes] =
        await Promise.allSettled([
          api.getHomeDashboard(),
          api.searchMatches({ origin, destination: dest, maxDetourKm: 5.0 }),
          api.getMyTrips(),
          api.getIncomingRequests(),
          api.getRebalanceEvents(),
        ]);

      if (dashRes.status === "fulfilled") setDashboard(dashRes.value);
      if (matchesRes.status === "fulfilled") setMatches(matchesRes.value);
      if (tripsRes.status === "fulfilled") setTrips(tripsRes.value);
      if (incRes.status === "fulfilled") {
        const mapped = mapIncomingToUi(incRes.value, pausedRideIdsRef.current);
        setOfferedRides(mapped.rides);
        setRideRequests(mapped.requests);
      }
      if (rebRes.status === "fulfilled") setRebalanceEvents(rebRes.value);
    },
    []
  );

  const enterOfflinePreview = useCallback(() => {
    setBackendConnected(false);
    setUser(PREVIEW_USER);
    setMatches(PREVIEW_MATCHES);
    setTrips(PREVIEW_TRIPS);
    setRebalanceEvents(PREVIEW_REBALANCE_EVENTS);
    setOfferedRides(INITIAL_OFFERED_RIDES);
    setRideRequests(INITIAL_RIDE_REQUESTS);
  }, []);

  useEffect(() => {
    let activeMount = true;
    if (PREVIEW_BYPASS) {
      setAuthChecking(false);
      return () => {
        activeMount = false;
      };
    }
    (async () => {
      try {
        const redirectMethod = await completeRedirectSignIn().catch(() => null);
        if (redirectMethod && activeMount) {
          try {
            const synced = await api.syncSession();
            if (!activeMount) return;
            setBackendConnected(true);
            setUser(synced);
            await hydrateWorkspace(synced);
            notify(
              redirectMethod === "google"
                ? `Signed in as ${synced.full_name}`
                : `Signed in via Phone (${synced.full_name})`
            );
          } catch (err) {
            if (!activeMount) return;
            if (OFFLINE_PREVIEW_ALLOWED) {
              enterOfflinePreview();
            } else {
              void logoutSession();
              notify(
                err instanceof Error
                  ? `Sign-in failed: ${err.message}`
                  : "Could not complete sign-in with backend."
              );
            }
          }
          return;
        }

        const existingToken = await getFreshAuthToken();
        if (!existingToken) return;

        try {
          const u = await api.getMe();
          if (!activeMount) return;
          setBackendConnected(true);
          setUser(u);
          await hydrateWorkspace(u);
        } catch {
          if (!activeMount) return;
          if (existingToken.startsWith("dev:") && OFFLINE_PREVIEW_ALLOWED) {
            enterOfflinePreview();
          } else {
            void logoutSession();
          }
        }
      } finally {
        if (activeMount) setAuthChecking(false);
      }
    })();

    return () => {
      activeMount = false;
    };
  }, [enterOfflinePreview, hydrateWorkspace]);

  const handleAuthenticate = async (method: "google" | "phone") => {
    try {
      const syncedUser = await api.syncSession();
      setBackendConnected(true);
      setUser(syncedUser);
      await hydrateWorkspace(syncedUser);
      notify(
        method === "google"
          ? `Signed in as ${syncedUser.full_name}`
          : `Signed in via Phone (${syncedUser.full_name})`
      );
    } catch (err) {
      if (OFFLINE_PREVIEW_ALLOWED) {
        enterOfflinePreview();
        notify(
          method === "google"
            ? "Signed in with Google (Preview Mode)"
            : "Signed in with Phone Number (Preview Mode)"
        );
        return;
      }
      await logoutSession().catch(() => undefined);
      setUser(null);
      const detail =
        err instanceof Error && err.message
          ? err.message
          : "Unable to connect to the authentication server.";
      throw new Error(`Sign-in could not be completed: ${detail}`);
    }
  };

  const handleDevLogin = () => {
    enterOfflinePreview();
    notify("Entered dev preview — signed in without an account");
  };

  const handleSignOut = async () => {
    await logoutSession();
    setUser(null);
    setDashboard(null);
    setTrips(OFFLINE_PREVIEW_ALLOWED ? PREVIEW_TRIPS : null);
    setMatches(OFFLINE_PREVIEW_ALLOWED ? PREVIEW_MATCHES : []);
    setRebalanceEvents(OFFLINE_PREVIEW_ALLOWED ? PREVIEW_REBALANCE_EVENTS : []);
    setOfferedRides(OFFLINE_PREVIEW_ALLOWED ? INITIAL_OFFERED_RIDES : []);
    setRideRequests(OFFLINE_PREVIEW_ALLOWED ? INITIAL_RIDE_REQUESTS : []);
    setOptimisticRequestedIds(new Set());
    setActive("home");
  };

  const handleRequestRide = async (
    match: MatchCardOut,
    seatsRequested = 1,
    paymentMethod = "UPI"
  ) => {
    const totalFare = Math.round(Number(match.fare_inr ?? 50) * seatsRequested);
    if (!backendConnected) {
      setOptimisticRequestedIds((prev) => new Set(prev).add(match.trip_id));
      notify(
        `Booking sent to ${match.driver.full_name} · ₹${totalFare} · pay via ${paymentMethod} after approval`
      );
      return;
    }
    setRequestingTripId(match.trip_id);
    setOptimisticRequestedIds((prev) => new Set(prev).add(match.trip_id));
    notify(
      `Booking sent to ${match.driver.full_name} · ₹${totalFare} · pay via ${paymentMethod} after approval`
    );
    try {
      await api.requestRide({
        trip_id: match.trip_id,
        pickup_name: pickup.name,
        pickup_lat: pickup.lat,
        pickup_lng: pickup.lng,
        dropoff_name: dropoff.name,
        seats_requested: seatsRequested,
      });
      void api.getMyTrips(true).then(setTrips).catch(() => {});
    } catch (err) {
      setOptimisticRequestedIds((prev) => {
        const next = new Set(prev);
        next.delete(match.trip_id);
        return next;
      });
      notify(err instanceof Error ? err.message : "Could not send ride request");
    } finally {
      setRequestingTripId(null);
    }
  };

  const handleBroadcastRequest = () => {
    const driversNotified = Math.max(4, Math.min(9, (matches.length || 3) * 2));
    setLiveRequest({
      id: `live-${Date.now()}`,
      originName: pickup.name,
      destinationName: dropoff.name,
      departureTime: formatTime24To12(searchTime),
      createdAt: Date.now(),
      driversNotified,
      viewedBy: 0,
      interested: 0,
      status: "searching",
    });
    navigateTo("home");
    notify(
      `Request sent to ${driversNotified} drivers near ${pickup.name} — live views update on Home`
    );
  };

  const handleCancelLiveRequest = () => {
    setLiveRequest(null);
    notify("Live ride request cancelled");
  };

  const handleReportTrip = (trip: TripTimelineItem) => {
    setConfirmAction({
      title: "Report an issue?",
      message: `Raise a concern about the ${trip.origin_name} → ${trip.destination_name} ride with ${trip.driver.full_name}. Campus safety reviews every report within 24 hours.`,
      confirmLabel: "Submit report",
      onConfirm: () => {
        notify("Report submitted — campus safety will follow up");
      },
    });
  };

  const handlePublishTrip = async (
    payload: Parameters<typeof api.createTrip>[0]
  ) => {
    if (
      user &&
      (user.is_banned ||
        user.is_suspended ||
        user.driver_verification_status !== "verified" ||
        (user.profession === "student" &&
          user.student_verification_status !== "verified"))
    ) {
      setOfferOpen(false);
      setVerifyPopupOpen(true);
      notify("Complete driver verification before publishing your ride");
      return;
    }

    if (!backendConnected) {
      const dt = new Date(payload.departure_at);
      const newRide: OfferedRide = {
        id: `ride-${Date.now()}`,
        origin: payload.origin_name,
        originDetail: payload.origin_landmark || "Custom Pickup",
        destination: payload.destination_name,
        destinationDetail: payload.destination_gate || "Main Gate",
        dateLabel: dt.toLocaleDateString("en-US", {
          weekday: "short",
          day: "numeric",
          month: "short",
        }),
        departureTime: dt.toLocaleTimeString("en-US", {
          hour: "2-digit",
          minute: "2-digit",
          hour12: true,
        }),
        vehicleType: payload.vehicle_type === "bike" ? "Bike" : "Car",
        totalSeats: payload.total_seats,
        maxDetourKm: payload.max_detour_km,
        pickupFlexibilityMin: payload.pickup_flexibility_min,
        airConditioned: payload.has_ac,
        paused: false,
      };
      setOfferedRides((prev) => [newRide, ...prev]);
      setOfferOpen(false);
      notify("Trip published — ready for student requests");
      return;
    }

    setOfferOpen(false);
    notify("Publishing your trip…");
    try {
      await api.createTrip(payload);
      notify("Trip published — matching students now");
      if (user) {
        void hydrateWorkspace(user);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Could not publish trip";
      notify(msg);
      if (msg.toLowerCase().includes("security wallet")) {
        setOfferOpen(false);
        navigateTo("profile");
      }
    }
  };

  const handleAcceptRequest = async (requestId: string) => {
    const target = rideRequests.find((r) => r.id === requestId);
    if (!target) return;
    const ride = offeredRides.find((r) => r.id === target.rideId);
    if (ride?.paused) {
      notify("Reopen bookings on this ride before accepting passengers");
      return;
    }
    if (ride) {
      const remainingAfter =
        ride.totalSeats -
        getFilledSeats(ride.id, rideRequests) -
        target.seatsRequested;
      if (remainingAfter < 0) {
        notify("No seats left on this ride");
        return;
      }
    }

    if (!backendConnected) {
      setRideRequests((prev) =>
        prev.map((r) => (r.id === requestId ? { ...r, status: "accepted" } : r))
      );
      notify(`Accepted ${target.requesterName}`);
      return;
    }

    setRideRequests((prev) =>
      prev.map((r) => (r.id === requestId ? { ...r, status: "accepted" } : r))
    );
    notify(`Accepted ${target.requesterName}`);
    try {
      await api.acceptRideRequest(requestId);
      if (user) {
        void api.getMyTrips(true).then(setTrips).catch(() => {});
        void api
          .getIncomingRequests(true)
          .then((inc) => {
            const mapped = mapIncomingToUi(inc, pausedRideIdsRef.current);
            setOfferedRides(mapped.rides);
            setRideRequests(mapped.requests);
          })
          .catch(() => {});
      }
    } catch (err) {
      setRideRequests((prev) =>
        prev.map((r) => (r.id === requestId ? { ...r, status: target.status } : r))
      );
      notify(err instanceof Error ? err.message : "Could not accept request");
    }
  };

  const handleRejectRequest = async (requestId: string) => {
    const target = rideRequests.find((r) => r.id === requestId);
    if (!target) return;

    if (!backendConnected) {
      setRideRequests((prev) =>
        prev.map((r) => (r.id === requestId ? { ...r, status: "rejected" } : r))
      );
      notify(
        target.status === "accepted"
          ? `Removed ${target.requesterName} from this ride`
          : `Declined ${target.requesterName}'s request`
      );
      return;
    }

    setRideRequests((prev) =>
      prev.map((r) => (r.id === requestId ? { ...r, status: "rejected" } : r))
    );
    notify(
      target.status === "accepted"
        ? `Removed ${target.requesterName} from this ride`
        : `Declined ${target.requesterName}'s request`
    );
    try {
      await api.declineRideRequest(requestId);
      if (user) {
        void api.getMyTrips(true).then(setTrips).catch(() => {});
        void api
          .getIncomingRequests(true)
          .then((inc) => {
            const mapped = mapIncomingToUi(inc, pausedRideIdsRef.current);
            setOfferedRides(mapped.rides);
            setRideRequests(mapped.requests);
          })
          .catch(() => {});
        void api.getMe().then(setUser).catch(() => {});
      }
    } catch (err) {
      setRideRequests((prev) =>
        prev.map((r) => (r.id === requestId ? { ...r, status: target.status } : r))
      );
      notify(err instanceof Error ? err.message : "Could not decline request");
    }
  };

  const handleResetRequestStatus = async (requestId: string) => {
    const target = rideRequests.find((r) => r.id === requestId);
    if (!target) return;
    setRideRequests((prev) =>
      prev.map((r) => (r.id === requestId ? { ...r, status: "pending" } : r))
    );
    notify(`Moved ${target.requesterName}'s request back to pending`);
    if (backendConnected) {
      try {
        await api.reopenRideRequest(requestId);
        if (user) {
          void api.getMyTrips(true).then(setTrips).catch(() => {});
          void api
            .getIncomingRequests(true)
            .then((inc) => {
              const mapped = mapIncomingToUi(inc, pausedRideIdsRef.current);
              setOfferedRides(mapped.rides);
              setRideRequests(mapped.requests);
            })
            .catch(() => {});
        }
      } catch (err) {
        setRideRequests((prev) =>
          prev.map((r) => (r.id === requestId ? { ...r, status: target.status } : r))
        );
        notify(err instanceof Error ? err.message : "Could not reopen request");
      }
    }
  };

  const handleToggleRidePaused = async (rideId: string) => {
    const target = offeredRides.find((r) => r.id === rideId);
    if (!target) return;
    const nextPaused = !target.paused;
    setPausedRideIds((prev) => {
      const next = new Set(prev);
      if (nextPaused) next.add(rideId);
      else next.delete(rideId);
      return next;
    });
    setOfferedRides((prev) =>
      prev.map((r) => (r.id === rideId ? { ...r, paused: nextPaused } : r))
    );
    notify(
      nextPaused
        ? `Paused bookings for ${target.origin} → ${target.destination}`
        : `Reopened bookings for ${target.origin} → ${target.destination}`
    );
    if (!backendConnected) return;
    try {
      const res = await api.toggleTripPause(rideId);
      setPausedRideIds((prev) => {
        const next = new Set(prev);
        if (res.is_paused) next.add(rideId);
        else next.delete(rideId);
        return next;
      });
      setOfferedRides((prev) =>
        prev.map((r) => (r.id === rideId ? { ...r, paused: res.is_paused } : r))
      );
    } catch (err) {
      setPausedRideIds((prev) => {
        const next = new Set(prev);
        if (target.paused) next.add(rideId);
        else next.delete(rideId);
        return next;
      });
      setOfferedRides((prev) =>
        prev.map((r) => (r.id === rideId ? { ...r, paused: target.paused } : r))
      );
      notify(err instanceof Error ? err.message : "Could not toggle ride status");
    }
  };

  const removeTripLocally = (tripId: string) => {
    setTrips((prev) =>
      prev
        ? {
            ...prev,
            upcoming: prev.upcoming.filter((t) => t.id !== tripId),
            active: prev.active.filter((t) => t.id !== tripId),
          }
        : prev
    );
  };

  const handleCancelTrip = async (tripId: string) => {
    const previousTrips = trips;
    removeTripLocally(tripId);
    notify("Trip cancelled");
    if (!backendConnected) {
      setRebalanceOpen(true);
      return;
    }
    try {
      const events = await api.cancelTrip(tripId);
      if (events.length > 0) {
        notify(`Trip cancelled — ${events.length} passenger(s) queued for rebalancing`);
      }
      if (user) {
        void hydrateWorkspace(user);
        void api.getMe().then(setUser).catch(() => {});
      }
    } catch (err) {
      setTrips(previousTrips);
      notify(err instanceof Error ? err.message : "Failed to cancel trip");
    }
  };

  const handleCancelBooking = async (tripId: string, requestId: string) => {
    const previousTrips = trips;
    removeTripLocally(tripId);
    notify("Booking cancelled — seats released");
    if (!backendConnected) return;
    try {
      await api.cancelRideRequest(requestId);
      if (user) {
        void hydrateWorkspace(user);
        void api.getMe().then(setUser).catch(() => {});
      }
    } catch (err) {
      setTrips(previousTrips);
      notify(err instanceof Error ? err.message : "Failed to cancel booking");
    }
  };

  const handleLogProgress = async (tripId: string, nextKm: number) => {
    const previousTrips = trips;
    setTrips((prev) =>
      prev
        ? {
            ...prev,
            upcoming: prev.upcoming.map((t) =>
              t.id === tripId ? { ...t, distance_traveled_km: nextKm } : t
            ),
            active: prev.active.map((t) =>
              t.id === tripId ? { ...t, distance_traveled_km: nextKm } : t
            ),
          }
        : prev
    );
    notify(`Updated ride distance to ${nextKm} km`);
    if (!backendConnected) return;
    try {
      await api.recordTripProgress(tripId, nextKm);
    } catch (err) {
      setTrips(previousTrips);
      notify(err instanceof Error ? err.message : "Could not update distance progress");
    }
  };

  const openTripCancelConfirm = (tripId: string, requestId?: string) => {
    const defaultMessage =
      "Any confirmed passengers will be notified and queued for rebalancing.";
    const title = requestId ? "Cancel This Booking?" : "Cancel This Trip?";
    setConfirmAction({
      title,
      message: defaultMessage,
      confirmLabel: requestId ? "Cancel Booking" : "Cancel Trip",
      danger: true,
      onConfirm: () => (requestId ? handleCancelBooking(tripId, requestId) : handleCancelTrip(tripId)),
    });
    if (!backendConnected) return;
    void api
      .getCancellationPreview(tripId, requestId)
      .then((prev) => {
        const feeNote = prev.will_charge_fee
          ? `Convenience Fee Warning: Rs ${Number(prev.fee_inr).toFixed(0)} will be deducted (${prev.trigger_reason}).`
          : `No convenience fee applies yet (${prev.minutes_until_departure} min to departure, ${prev.distance_traveled_km.toFixed(1)} km traveled).`;
        setConfirmAction((curr) =>
          curr && curr.title === title ? { ...curr, message: feeNote } : curr
        );
      })
      .catch(() => undefined);
  };

  const handleStartTrip = async (tripId: string) => {
    const previousTrips = trips;
    setTrips((prev) => {
      if (!prev) return prev;
      const target = prev.upcoming.find((t) => t.id === tripId);
      if (!target) return prev;
      return {
        ...prev,
        upcoming: prev.upcoming.filter((t) => t.id !== tripId),
        active: [{ ...target, status: "active" }, ...prev.active],
      };
    });
    notify("Trip started — now in Active tab");
    if (!backendConnected) return;
    try {
      await api.startTrip(tripId);
      if (user) void hydrateWorkspace(user);
    } catch (err) {
      setTrips(previousTrips);
      notify(err instanceof Error ? err.message : "Could not start trip");
    }
  };

  const handleRefreshTrips = useCallback(async () => {
    if (!backendConnected || !user) return;
    const [tripsRes, incRes] = await Promise.allSettled([
      api.getMyTrips(true),
      api.getIncomingRequests(true),
    ]);
    if (tripsRes.status === "fulfilled") {
      setTrips(tripsRes.value);
    } else {
      notify(
        tripsRes.reason instanceof Error
          ? tripsRes.reason.message
          : "Could not load your trips"
      );
    }
    if (incRes.status === "fulfilled") {
      const mapped = mapIncomingToUi(incRes.value, pausedRideIds);
      setOfferedRides(mapped.rides);
      setRideRequests(mapped.requests);
    }
  }, [backendConnected, pausedRideIds, user]);

  const handleCompleteTrip = async (tripId: string) => {
    const previousTrips = trips;
    setTrips((prev) => {
      if (!prev) return prev;
      const target =
        prev.upcoming.find((t) => t.id === tripId) ??
        prev.active.find((t) => t.id === tripId);
      if (!target) return prev;
      return {
        ...prev,
        upcoming: prev.upcoming.filter((t) => t.id !== tripId),
        active: prev.active.filter((t) => t.id !== tripId),
        completed: [{ ...target, status: "completed" }, ...prev.completed],
      };
    });
    notify("Trip marked completed — impact updated");
    if (!backendConnected) return;
    try {
      await api.completeTrip(tripId);
      if (user) void hydrateWorkspace(user);
    } catch (err) {
      setTrips(previousTrips);
      notify(err instanceof Error ? err.message : "Failed to complete trip");
    }
  };

  const handleAcceptRebalance = async (
    eventId: string,
    selectedTripId: string
  ) => {
    if (!backendConnected) {
      setRebalanceEvents((prev) =>
        prev.map((ev) =>
          ev.id === eventId
            ? {
                ...ev,
                selected_trip_id: selectedTripId,
                reassigned_passengers: ev.reassigned_passengers + 1,
                status: "reassigned",
              }
            : ev
        )
      );
      notify("Reassigned to alternate ride");
      return;
    }
    await api.acceptRebalanceEvent(eventId, selectedTripId);
    notify("Reassigned to alternate ride");
    if (user) {
      await hydrateWorkspace(user);
    }
  };

  const handleUpdateProfile = async (payload: {
    full_name: string;
    email: string;
    phone: string;
    campus_name: string;
    home_area: string;
    department: string;
    academic_year: string;
    bio: string;
  }) => {
    if (!backendConnected) {
      const initials = payload.full_name
        .split(" ")
        .map((n) => n[0])
        .join("")
        .slice(0, 2)
        .toUpperCase();
      setUser((prev) =>
        prev ? { ...prev, ...payload, initials: initials || prev.initials } : prev
      );
      notify("Profile updated");
      return;
    }
    const updated = await api.updateProfile(payload);
    setUser(updated);
    notify("Profile updated");
  };

  const handleSubmitFeedback = async (payload: {
    trip_id: string;
    rating: number;
    comment: string;
    is_negative_report: boolean;
    report_reason?: string;
  }) => {
    if (backendConnected) {
      await api.submitFeedback(payload);
    }
    notify("Feedback submitted — thank you for rating your ride");
  };

  useEffect(() => {
    const onPopState = () => {
      setActive(isAdminPath() ? "admin" : "home");
    };
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, []);

  useEffect(() => {
    if (authChecking || !user) return;
    if (active === "admin" && !isAdmin) {
      if (isAdminPath()) {
        window.history.replaceState(null, "", "/");
      }
      setActive("home");
      notify("Admin access is restricted to authorized accounts.");
    }
  }, [active, authChecking, isAdmin, user]);

  // Auto-refresh matches, trips, and incoming requests when switching tabs or changing search filters
  useEffect(() => {
    if (!user || !backendConnected) return;
    if (active === "find" || active === "home") {
      void refreshMatches(pickup, dropoff, searchDate, searchTime, maxDetour, acOnly, showAllRides);
    }
    if (active === "trips") {
      void api.getMyTrips(true).then(setTrips).catch(() => {});
    }
    if (active === "requests" || active === "trips") {
      void api
        .getIncomingRequests(true)
        .then((inc) => {
          const mapped = mapIncomingToUi(inc, pausedRideIds);
          setOfferedRides(mapped.rides);
          setRideRequests(mapped.requests);
        })
        .catch(() => {});
    }
  }, [
    user,
    backendConnected,
    active,
    pickup,
    dropoff,
    searchDate,
    searchTime,
    maxDetour,
    acOnly,
    showAllRides,
    refreshMatches,
    pausedRideIds,
  ]);

  // Real-time background synchronization across driver & passenger views
  useEffect(() => {
    if (!user || !backendConnected || active === "admin") return;

    const syncLive = () => {
      if (typeof document !== "undefined" && document.visibilityState !== "visible") {
        return;
      }
      void Promise.allSettled([
        api.getMyTrips(true),
        api.getIncomingRequests(true),
        api.getHomeDashboard(true),
        api.searchMatches({
          origin: pickup.name,
          destination: dropoff.name,
          originLat: pickup.lat,
          originLng: pickup.lng,
          destLat: dropoff.lat,
          destLng: dropoff.lng,
          departureAt: searchDate
            ? new Date(`${searchDate}T${searchTime || "08:00"}:00`).toISOString()
            : undefined,
          maxDetourKm: maxDetour,
          acOnly,
          showAll: showAllRides,
        }),
      ]).then(([tripsRes, incRes, dashRes, matchesRes]) => {
        if (tripsRes.status === "fulfilled") setTrips(tripsRes.value);
        if (incRes.status === "fulfilled") {
          const mapped = mapIncomingToUi(incRes.value, pausedRideIds);
          setOfferedRides(mapped.rides);
          setRideRequests(mapped.requests);
        }
        if (dashRes.status === "fulfilled") setDashboard(dashRes.value);
        if (matchesRes.status === "fulfilled") setMatches(matchesRes.value);
      });
    };

    const intervalId = window.setInterval(syncLive, 4000);
    const onVisibilityOrFocus = () => {
      if (document.visibilityState === "visible") {
        syncLive();
      }
    };
    window.addEventListener("focus", onVisibilityOrFocus);
    document.addEventListener("visibilitychange", onVisibilityOrFocus);
    return () => {
      window.clearInterval(intervalId);
      window.removeEventListener("focus", onVisibilityOrFocus);
      document.removeEventListener("visibilitychange", onVisibilityOrFocus);
    };
  }, [
    user,
    backendConnected,
    active,
    pickup,
    dropoff,
    searchDate,
    searchTime,
    maxDetour,
    acOnly,
    showAllRides,
    pausedRideIds,
  ]);

  const navigateTo = useCallback((id: string) => {
    if (id === "admin") {
      if (!isAdmin) {
        if (isAdminPath()) {
          window.history.replaceState(null, "", "/");
        }
        setActive("home");
        return;
      }
      if (!isAdminPath()) {
        window.history.pushState(null, "", "/admin");
      }
      setActive("admin");
      return;
    }
    if (isAdminPath()) {
      window.history.pushState(null, "", "/");
    }
    setActive(id);
  }, [isAdmin]);

  const handleModeChange = (next: CommuteMode) => {
    setCommuteMode(next);
    if (next === "driver" && active === "find") navigateTo("home");
    if (next === "passenger" && active === "requests") navigateTo("home");
    notify(
      next === "driver"
        ? "Driver mode — offer seats and earn on your route"
        : "Passenger mode — find and book shared rides"
    );
  };

  const handleOpenOffer = () => {
    if (
      user &&
      (user.is_banned ||
        user.is_suspended ||
        user.driver_verification_status !== "verified" ||
        (user.profession === "student" &&
          user.student_verification_status !== "verified"))
    ) {
      setVerifyPopupOpen(true);
      return;
    }
    setOfferOpen(true);
  };

  const navigate = (id: string) => {
    if (id === "offer") handleOpenOffer();
    else navigateTo(id);
  };

  if (authChecking) {
    return (
      <div className="app-shell">
        <main className="page profile-page">
          <div className="empty-state">
            <p>Connecting to CommuteX...</p>
          </div>
        </main>
      </div>
    );
  }

  if (!user) {
    return <AuthScreen onAuthenticate={handleAuthenticate} onDevLogin={import.meta.env.DEV ? handleDevLogin : undefined} />;
  }

  const pendingRequestsCount = rideRequests.filter(
    (r) => r.status === "pending"
  ).length;
  const hasUnread =
    (dashboard?.unread_notifications ?? 0) > 0 ||
    rebalanceEvents.some((e) => e.status === "pending");

  return (
    <div className="app-shell">
      <Header
        active={active}
        setActive={navigate}
        onOpenProfileSection={(sec) => {
          setProfileSection(sec);
          navigateTo("profile");
        }}
        showRebalance={() => setRebalanceOpen(true)}
        onSignOut={() => void handleSignOut()}
        user={user}
        isAdmin={isAdmin}
        hasUnread={hasUnread}
        pendingCount={pendingRequestsCount}
        mode={commuteMode}
        onModeChange={handleModeChange}
      />
      {active === "home" && commuteMode === "driver" && (
        <DriverHome
          user={user}
          offeredRides={offeredRides}
          requests={rideRequests}
          trips={trips}
          onOpenOffer={handleOpenOffer}
          onOpenRequests={() => navigateTo("requests")}
          onOpenHistory={() => navigateTo("history")}
        />
      )}
      {active === "home" && commuteMode === "passenger" && (
        <PassengerHome
          user={user}
          dashboard={dashboard}
          pickup={pickup}
          dropoff={dropoff}
          onChangePickup={setPickup}
          onChangeDropoff={setDropoff}
          departureTime={searchTime}
          onChangeDepartureTime={setSearchTime}
          matches={matches}
          trips={trips}
          onRequestRide={(m) => setBookingMatch(m)}
          requestingTripId={requestingTripId}
          requestedTripIds={requestedTripIds}
          onBrowseMatches={() => navigateTo("find")}
          onOpenOffer={handleOpenOffer}
          onOpenPicker={setPickerTarget}
          liveRequest={liveRequest}
          onBroadcast={handleBroadcastRequest}
          onCancelBroadcast={handleCancelLiveRequest}
        />
      )}
      {active === "find" && (
        <FindRide
          matches={matches}
          pickup={pickup}
          dropoff={dropoff}
          onChangePickup={setPickup}
          onChangeDropoff={setDropoff}
          travelDate={searchDate}
          setTravelDate={setSearchDate}
          departureTime={searchTime}
          setDepartureTime={setSearchTime}
          acOnly={acOnly}
          setAcOnly={setAcOnly}
          maxDetour={maxDetour}
          setMaxDetour={setMaxDetour}
          showAllRides={showAllRides}
          setShowAllRides={setShowAllRides}
          onSearch={() => void refreshMatches()}
          onRequestRide={(m) => setBookingMatch(m)}
          requestingTripId={requestingTripId}
          requestedTripIds={requestedTripIds}
          loading={searchLoading}
          onOpenPicker={setPickerTarget}
        />
      )}
      {active === "requests" && (
        <RideRequestsPage
          offeredRides={offeredRides}
          requests={rideRequests}
          onAccept={(id) => void handleAcceptRequest(id)}
          onReject={(id) => {
            const target = rideRequests.find((r) => r.id === id);
            const isAccepted = target?.status === "accepted";
            setConfirmAction({
              title: isAccepted ? "Remove Passenger?" : "Decline Ride Request?",
              message: target
                ? isAccepted
                  ? `Remove ${target.requesterName} from this ride? Their confirmed seat will be released.`
                  : `Decline ${target.requesterName}'s ride request?`
                : "Decline this ride request?",
              confirmLabel: isAccepted ? "Remove Passenger" : "Decline Request",
              danger: true,
              onConfirm: () => handleRejectRequest(id),
            });
          }}
          onResetStatus={handleResetRequestStatus}
          onToggleRidePaused={handleToggleRidePaused}
          onOpenOffer={handleOpenOffer}
        />
      )}
      {active === "trips" && (
        <Trips
          trips={trips}
          backendConnected={backendConnected}
          mode={commuteMode}
          openOffer={handleOpenOffer}
          onFindRide={() => navigateTo("find")}
          onManageRequests={() => navigateTo("requests")}
          onStartTrip={(id) => void handleStartTrip(id)}
          onCancelTrip={(id) => void openTripCancelConfirm(id)}
          onCancelBooking={(tripId, reqId) => void openTripCancelConfirm(tripId, reqId)}
          onLogProgress={(tripId, nextKm) => void handleLogProgress(tripId, nextKm)}
          onCompleteTrip={(id) => void handleCompleteTrip(id)}
          onRefreshTrips={handleRefreshTrips}
          onRateTrip={(trip) => setFeedbackTrip(trip)}
          onOpenHistory={() => navigateTo("history")}
        />
      )}
      {active === "history" && (
        <HistoryPage
          trips={trips}
          mode={commuteMode}
          backendConnected={backendConnected}
          onRefreshTrips={handleRefreshTrips}
          onFindRide={() => navigateTo("find")}
          onOfferRide={handleOpenOffer}
          onReportTrip={handleReportTrip}
        />
      )}
      {active === "admin" && isAdmin && (
        <AdminDashboard
          backendConnected={backendConnected}
          currentUser={user}
          onUserUpdated={setUser}
          onNotify={notify}
        />
      )}
      {active === "profile" && (
        <ProfileAndVerification
          user={user}
          backendConnected={backendConnected}
          initialSection={profileSection}
          onUpdateProfile={handleUpdateProfile}
          onUserUpdated={setUser}
          onNotify={notify}
          onSignOut={() => void handleSignOut()}
        />
      )}
      {offerOpen && (
        <OfferDrawer
          close={() => setOfferOpen(false)}
          user={user}
          backendConnected={backendConnected}
          onGoVerify={() => {
            setProfileSection("wallet");
            navigateTo("profile");
          }}
          pickup={pickup}
          dropoff={dropoff}
          onChangePickup={setPickup}
          onChangeDropoff={setDropoff}
          onPublish={handlePublishTrip}
        />
      )}
      {verifyPopupOpen && (
        <OfferVerificationPopup
          user={user}
          backendConnected={backendConnected}
          onClose={() => setVerifyPopupOpen(false)}
          onUserUpdated={setUser}
          onNotify={notify}
          onOpenProfile={() => {
            setVerifyPopupOpen(false);
            setActive("profile");
          }}
        />
      )}
      {feedbackTrip && (
        <FeedbackModal
          trip={feedbackTrip}
          onClose={() => setFeedbackTrip(null)}
          onSubmit={handleSubmitFeedback}
        />
      )}
      {pickerTarget && (
        <LocationPickerModal
          target={pickerTarget}
          pickup={pickup}
          dropoff={dropoff}
          onApply={(target, location) => {
            if (target === "pickup") setPickup(location);
            else setDropoff(location);
          }}
          onClose={() => setPickerTarget(null)}
        />
      )}
      {bookingMatch && (
        <DriverBookingModal
          match={bookingMatch}
          pickupName={pickup.name}
          dropoffName={dropoff.name}
          backendConnected={backendConnected}
          walletBalance={Number(user.wallet_balance_inr ?? 0)}
          alreadyRequested={requestedTripIds.has(bookingMatch.trip_id)}
          onClose={() => setBookingMatch(null)}
          onConfirmBooking={handleRequestRide}
        />
      )}
      {rebalanceOpen && (
        <RebalanceModal
          close={() => setRebalanceOpen(false)}
          events={rebalanceEvents}
          onAccept={handleAcceptRebalance}
        />
      )}
      {confirmAction && (
        <ConfirmDialog
          title={confirmAction.title}
          message={confirmAction.message}
          confirmLabel={confirmAction.confirmLabel}
          danger={confirmAction.danger}
          busy={confirmBusy}
          onCancel={() => !confirmBusy && setConfirmAction(null)}
          onConfirm={async () => {
            setConfirmBusy(true);
            try {
              await confirmAction.onConfirm();
              setConfirmAction(null);
            } finally {
              setConfirmBusy(false);
            }
          }}
        />
      )}
      {toast && (
        <div className="toast">
          <span>
            <Icon name="shield" size={18} />
          </span>
          <div>
            <strong>{toast}</strong>
            <small>We’ll notify you when there’s an update.</small>
          </div>
        </div>
      )}
    </div>
  );
}
