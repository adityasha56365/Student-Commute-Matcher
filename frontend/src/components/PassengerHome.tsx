import { useState } from "react";
import type {
  HomeDashboardOut,
  MatchCardOut,
  TripsListResponse,
  UserOut,
} from "../types/api";
import type { LiveRideRequest } from "../types/commute";
import type { MapLocation } from "./CampusMap";
import LocationSearchInput from "./LocationSearchInput";
import { Button, Icon } from "./ui";

const DEPARTURE_SLOTS = ["07:45", "08:00", "08:15", "08:30", "09:00"];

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

function formatInr(value: string | number): string {
  const num = Number(value);
  if (Number.isNaN(num)) return String(value);
  return Math.round(num).toLocaleString("en-IN");
}

interface PassengerHomeProps {
  user: UserOut;
  dashboard: HomeDashboardOut | null;
  pickup: MapLocation;
  dropoff: MapLocation;
  onChangePickup: (loc: MapLocation) => void;
  onChangeDropoff: (loc: MapLocation) => void;
  departureTime: string;
  onChangeDepartureTime: (time: string) => void;
  matches: MatchCardOut[];
  trips: TripsListResponse | null;
  onRequestRide: (match: MatchCardOut) => void;
  requestingTripId: string | null;
  requestedTripIds: Set<string>;
  onBrowseMatches: () => void;
  onOpenOffer: () => void;
  onOpenPicker: (target: "pickup" | "dropoff") => void;
  liveRequest: LiveRideRequest | null;
  onBroadcast: () => void;
  onCancelBroadcast: () => void;
}

export default function PassengerHome({
  user,
  dashboard,
  pickup,
  dropoff,
  onChangePickup,
  onChangeDropoff,
  departureTime,
  onChangeDepartureTime,
  matches,
  trips,
  onRequestRide,
  requestingTripId,
  requestedTripIds,
  onBrowseMatches,
  onOpenOffer,
  onOpenPicker,
  liveRequest,
  onBroadcast,
  onCancelBroadcast,
}: PassengerHomeProps) {
  const [editingTime, setEditingTime] = useState(false);
  const firstName = dashboard?.greeting_name ?? user.full_name.split(" ")[0];
  const depTime = formatTime24To12(departureTime);

  const todayLabel = new Date()
    .toLocaleDateString("en-US", {
      weekday: "long",
      day: "numeric",
      month: "short",
    })
    .toUpperCase();

  const completedRides = (trips?.completed ?? []).filter(
    (trip) => trip.role === "passenger"
  );
  const saved = completedRides.reduce(
    (total, trip) => total + Number(trip.estimated_saving_inr ?? 0),
    0
  );
  const co2 = completedRides.reduce(
    (total, trip) => total + Number(trip.estimated_co2_kg ?? 0),
    0
  );

  const progress = liveRequest
    ? Math.min(
        100,
        Math.round((liveRequest.viewedBy / Math.max(1, liveRequest.driversNotified)) * 100)
      )
    : 0;

  return (
    <main className="page home-page">
      <section className="welcome-row">
        <div className="welcome-copy">
          <h1>
            {greetingForNow()}, {firstName}.
          </h1>
          <p className="welcome-sub">
            {pickup.name} → {dropoff.name} · {depTime}
          </p>
          <div className="home-impact" aria-label="Your commute impact">
            <span>
              <Icon name="leaf" size={13} />₹{formatInr(saved)} saved
            </span>
            <span>{co2.toFixed(1)} kg CO₂ avoided</span>
            <span>
              {completedRides.length} shared ride
              {completedRides.length === 1 ? "" : "s"} this month
            </span>
          </div>
        </div>
        <div className="welcome-side">
          <span className="today-chip">{todayLabel}</span>
          <span className="welcome-verified">
            <Icon name="shield" size={13} />
            Verified campus network
          </span>
        </div>
      </section>

      {liveRequest && (
        <section className="request-tracker" aria-label="Live ride request">
          <div className="request-tracker-head">
            <span className="request-live">
              <i />
              {liveRequest.status === "responses"
                ? "DRIVERS RESPONDING"
                : "LIVE REQUEST"}
            </span>
            <button type="button" onClick={onCancelBroadcast}>
              Cancel request
            </button>
          </div>
          <h2>
            {liveRequest.originName} → {liveRequest.destinationName}
          </h2>
          <p className="request-sub">
            Departure {liveRequest.departureTime} · request broadcast to nearby
            verified drivers
          </p>
          <div className="request-progress">
            <i style={{ width: `${progress}%` }} />
          </div>
          <div className="request-stats">
            <span>
              <strong>{liveRequest.driversNotified}</strong> notified
            </span>
            <span>
              <strong>{liveRequest.viewedBy}</strong> viewed
            </span>
            <span>
              <strong>{liveRequest.interested}</strong> interested
            </span>
            <button type="button" onClick={onBrowseMatches}>
              See matches
            </button>
          </div>
        </section>
      )}

      <section className="commute-planner no-map">
        <div className="planner-copy">
          <div className="section-label">
            <span></span>
            TODAY’S COMMUTE
          </div>
          <div className="route-points">
            <div className="cx-stop-row">
              <span className="point start"></span>
              <div className="cx-stop-picker">
                <small>FROM</small>
                <LocationSearchInput
                  value={pickup}
                  onChange={onChangePickup}
                  placeholder="Type starting location..."
                  ariaLabel="Search starting point"
                />
                <span>{pickup.subtitle}</span>
              </div>
              <button
                type="button"
                className="cx-map-pick"
                onClick={() => onOpenPicker("pickup")}
              >
                <Icon name="pin" size={13} />
                Map
              </button>
            </div>
            <div className="route-stem"></div>
            <div className="cx-stop-row">
              <span className="point end"></span>
              <div className="cx-stop-picker">
                <small>TO</small>
                <LocationSearchInput
                  value={dropoff}
                  onChange={onChangeDropoff}
                  placeholder="Type destination..."
                  ariaLabel="Search drop-off point"
                />
                <span>{dropoff.subtitle}</span>
              </div>
              <button
                type="button"
                className="cx-map-pick"
                onClick={() => onOpenPicker("dropoff")}
              >
                <Icon name="pin" size={13} />
                Map
              </button>
            </div>
          </div>
          <div className="departure">
            <Icon name="clock" size={18} />
            <span>
              <small>DEPARTURE</small>
              {!editingTime ? (
                <strong>{depTime}</strong>
              ) : (
                <select
                  aria-label="Select departure time"
                  className="cx-time-select"
                  value={departureTime}
                  onChange={(e) => {
                    onChangeDepartureTime(e.target.value);
                    setEditingTime(false);
                  }}
                >
                  {DEPARTURE_SLOTS.map((slot) => (
                    <option key={slot} value={slot}>
                      {formatTime24To12(slot)}
                    </option>
                  ))}
                </select>
              )}
            </span>
            <button type="button" onClick={() => setEditingTime((v) => !v)}>
              {editingTime ? "Done" : "Change"}
            </button>
          </div>
          <div className="planner-actions">
            <Button onClick={onBroadcast} icon="search">
              {liveRequest ? "Update request" : "Request this ride"}
            </Button>
            <Button variant="secondary" icon="arrow" onClick={onBrowseMatches}>
              Browse matches
            </Button>
            <Button variant="text" onClick={onOpenOffer}>
              Offer a ride
            </Button>
          </div>
          <p className="planner-hint">
            We broadcast your request to verified drivers on the{" "}
            {pickup.name} → {dropoff.name} corridor and track every view live
            here.
          </p>
        </div>
      </section>

      <section className="recommended-section" aria-label="Recommended rides">
        <div className="recommended-head">
          <div>
            <p className="eyebrow">RIDES ALONG YOUR ROUTE</p>
            <h2>
              {matches.length > 0
                ? `${matches.length} driver${matches.length === 1 ? "" : "s"} going your way`
                : "No drivers on this route yet"}
            </h2>
          </div>
          <Button variant="secondary" icon="arrow" onClick={onBrowseMatches}>
            See all
          </Button>
        </div>

        {matches.length === 0 ? (
          <article className="recommended-empty">
            <p>
              No cars are heading from {pickup.name} to {dropoff.name} right
              now. Broadcast your request and nearby drivers get notified
              instantly.
            </p>
            <Button variant="secondary" onClick={onBroadcast}>
              Broadcast this request
            </Button>
          </article>
        ) : (
          <div className="ride-options">
            {matches.slice(0, 3).map((match, index) => {
              const isRequested = requestedTripIds.has(match.trip_id);
              const isRequesting = requestingTripId === match.trip_id;
              return (
                <article className="ride-option" key={match.trip_id}>
                  <span className="ride-rank">{index + 1}</span>
                  <div className={`avatar ${match.driver.avatar_tone}`}>
                    {match.driver.profile_picture ? (
                      <img
                        src={match.driver.profile_picture}
                        alt={match.driver.full_name}
                      />
                    ) : (
                      match.driver.initials
                    )}
                    {match.driver.is_verified && (
                      <span>
                        <Icon name="shield" size={10} />
                      </span>
                    )}
                  </div>
                  <div className="ride-driver">
                    <strong>{match.driver.full_name}</strong>
                    <small>
                      {match.vehicle_type === "bike" ? "Bike" : "Car"}
                      {match.has_ac ? " · AC" : ""} ·{" "}
                      {match.driver.shared_trips_count} shared trips
                    </small>
                    <span className="ride-meta-mobile">
                      {match.departure_label} · ₹{formatInr(match.fare_inr ?? 50)} ·{" "}
                      {match.available_seats} left
                    </span>
                  </div>
                  <div className="ride-when">
                    <strong>{match.departure_label}</strong>
                    <small>departs</small>
                  </div>
                  <div className="ride-match">
                    <strong>{match.match_score}%</strong>
                    <small>match</small>
                  </div>
                  <div className="ride-fare">
                    <strong>₹{formatInr(match.fare_inr ?? 50)}</strong>
                    <small>
                      per seat · {match.available_seats} left
                    </small>
                  </div>
                  <Button
                    variant={isRequested ? "secondary" : "primary"}
                    disabled={isRequested || isRequesting}
                    onClick={() => onRequestRide(match)}
                  >
                    {isRequested
                      ? "Requested"
                      : isRequesting
                        ? "Sending"
                        : "Book"}
                  </Button>
                </article>
              );
            })}
          </div>
        )}
      </section>
    </main>
  );
}
