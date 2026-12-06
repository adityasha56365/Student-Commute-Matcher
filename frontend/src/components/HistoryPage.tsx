import { useEffect, useMemo, useState } from "react";
import type { TripsListResponse, TripTimelineItem } from "../types/api";
import { Button, Icon } from "./ui";

function formatInr(value: string | number): string {
  const num = Number(value);
  if (Number.isNaN(num)) return String(value);
  return Math.round(num).toLocaleString("en-IN");
}

type CommuteMode = "passenger" | "driver";
type StatusFilter = "all" | "completed" | "cancelled";

interface HistoryPageProps {
  trips: TripsListResponse | null;
  mode: CommuteMode;
  backendConnected: boolean;
  onRefreshTrips: () => Promise<void>;
  onFindRide: () => void;
  onOfferRide: () => void;
  onReportTrip: (trip: TripTimelineItem) => void;
}

export default function HistoryPage({
  trips,
  mode,
  backendConnected,
  onRefreshTrips,
  onFindRide,
  onOfferRide,
  onReportTrip,
}: HistoryPageProps) {
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const isPassenger = mode === "passenger";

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

  const modeTrips = useMemo(() => {
    const all = [...(trips?.completed ?? []), ...(trips?.cancelled ?? [])]
      .filter((item) => item.role === mode)
      .sort(
        (a, b) =>
          new Date(b.departure_at).getTime() -
          new Date(a.departure_at).getTime()
      );
    if (statusFilter === "all") return all;
    return all.filter((item) =>
      statusFilter === "completed"
        ? item.status === "completed"
        : item.status === "cancelled"
    );
  }, [trips, mode, statusFilter]);

  const completed = (trips?.completed ?? []).filter(
    (item) => item.role === mode
  );
  const saved = completed
    .filter((item) => item.role === "passenger")
    .reduce((total, item) => total + Number(item.estimated_saving_inr ?? 0), 0);
  const spent = completed
    .filter((item) => item.role === "passenger")
    .reduce(
      (total, item) =>
        total + Number(item.total_fare_inr ?? item.fare_inr ?? 0),
      0
    );
  const earned = completed
    .filter((item) => item.role === "driver")
    .reduce(
      (total, item) => total + Number(item.total_fare_inr ?? item.fare_inr ?? 0),
      0
    );
  const passengersCarried = completed
    .filter((item) => item.role === "driver")
    .reduce((total, item) => total + item.passengers.length, 0);
  const co2 = completed.reduce(
    (total, item) => total + Number(item.estimated_co2_kg ?? 0),
    0
  );

  const tripAmount = (item: TripTimelineItem) =>
    Number(item.total_fare_inr ?? item.fare_inr ?? 0);

  const renderDetails = (item: TripTimelineItem) => {
    const isCompleted = item.status === "completed";
    const fare = tripAmount(item);
    if (isPassenger) {
      return (
        <div className="history-detail">
          <div className="history-detail-grid">
            <div>
              <small>DRIVER</small>
              <strong>{item.driver.full_name}</strong>
              <span>{item.driver.email || "Email shared on request"}</span>
              {item.driver.phone && <span>{item.driver.phone}</span>}
            </div>
            <div>
              <small>VEHICLE</small>
              <strong>
                {item.driver.vehicle_label || item.vehicle_type.toUpperCase()}
              </strong>
              <span>
                {item.driver.vehicle_registration || "Registration on file"}
                {item.has_ac ? " · AC" : ""}
              </span>
            </div>
            <div>
              <small>{isCompleted ? "FARE PAID" : "FARE"}</small>
              <strong>{isCompleted ? `₹${formatInr(fare)}` : "No charge"}</strong>
              <span>
                {item.seats_requested ?? 1} seat
                {(item.seats_requested ?? 1) === 1 ? "" : "s"} · ₹
                {formatInr(item.estimated_saving_inr)} saved
              </span>
            </div>
            <div>
              <small>IMPACT</small>
              <strong>{Number(item.estimated_co2_kg ?? 0).toFixed(1)} kg</strong>
              <span>CO₂ avoided</span>
            </div>
          </div>
          <div className="history-detail-actions">
            <span>
              Picked up at {item.pickup_name || item.origin_landmark} · dropped
              at {item.dropoff_name || item.destination_gate}
            </span>
            <Button
              variant="secondary"
              icon="shield"
              onClick={() => onReportTrip(item)}
            >
              Report an issue
            </Button>
          </div>
        </div>
      );
    }

    return (
      <div className="history-detail">
        <div className="history-detail-grid">
          <div>
            <small>EARNED</small>
            <strong>{isCompleted ? `₹${formatInr(fare)}` : "No charge"}</strong>
            <span>{Number(item.distance_traveled_km ?? 0).toFixed(1)} km driven</span>
          </div>
          <div>
            <small>PASSENGERS</small>
            <strong>{item.passengers.length}</strong>
            <span>
              {item.passengers.filter((p) => p.status === "completed").length}{" "}
              completed rides
            </span>
          </div>
          <div>
            <small>SEATS</small>
            <strong>
              {item.total_seats - item.available_seats}/{item.total_seats}
            </strong>
            <span>filled on this trip</span>
          </div>
          <div>
            <small>IMPACT</small>
            <strong>{Number(item.estimated_co2_kg ?? 0).toFixed(1)} kg</strong>
            <span>CO₂ avoided</span>
          </div>
        </div>
        <div className="history-passengers">
          <small>PASSENGERS ON THIS RIDE</small>
          {item.passengers.length === 0 ? (
            <span>No passenger details recorded.</span>
          ) : (
            item.passengers.map((passenger) => (
              <span key={passenger.id}>
                <b>{passenger.initials}</b>
                {passenger.full_name}
                {passenger.pickup_name ? ` · ${passenger.pickup_name}` : ""}
              </span>
            ))
          )}
        </div>
        <div className="history-detail-actions">
          <span>
            {item.origin_name} → {item.destination_name}
          </span>
          <Button
            variant="secondary"
            icon="shield"
            onClick={() => onReportTrip(item)}
          >
            Report an issue
          </Button>
        </div>
      </div>
    );
  };

  const renderItem = (item: TripTimelineItem) => {
    const departure = new Date(item.departure_at);
    const isCompleted = item.status === "completed";
    const fare = tripAmount(item);
    const isExpanded = expandedId === item.id;
    const riders = item.passengers.length || 1;

    return (
      <article
        className={`history-item ${isExpanded ? "expanded" : ""}`}
        key={`${item.role}-${item.id}`}
      >
        <div className="history-date">
          <strong>{departure.getDate()}</strong>
          <span>
            {departure
              .toLocaleDateString("en-US", { month: "short" })
              .toUpperCase()}
          </span>
        </div>
        <button
          type="button"
          className="history-main"
          onClick={() => setExpandedId(isExpanded ? null : item.id)}
          aria-expanded={isExpanded}
        >
          <span className="history-title">
            <strong>
              {item.pickup_name || item.origin_name} →{" "}
              {item.dropoff_name || item.destination_name}
            </strong>
            <span
              className={`history-chip ${isCompleted ? "done" : "cancelled"}`}
            >
              {isCompleted ? "Completed" : "Cancelled"}
            </span>
          </span>
          <small>
            {departure.toLocaleDateString("en-US", {
              weekday: "short",
              day: "numeric",
              month: "short",
            })}{" "}
            ·{" "}
            {departure.toLocaleTimeString("en-US", {
              hour: "2-digit",
              minute: "2-digit",
            })}
            {isPassenger
              ? ` · ${riders} rider${riders === 1 ? "" : "s"} · with ${item.driver.full_name}`
              : ` · ${item.passengers.length} passenger${
                  item.passengers.length === 1 ? "" : "s"
                }`}
          </small>
        </button>
        <div className="history-meta">
          <strong>
            {isCompleted ? `₹${formatInr(fare)}` : "No charge"}
            <em>{isPassenger ? " paid" : " earned"}</em>
          </strong>
          <small>
            {isCompleted
              ? isPassenger
                ? `₹${formatInr(item.estimated_saving_inr)} saved`
                : `${item.passengers.length} seats shared`
              : "Cancelled trip"}
          </small>
        </div>
        <button
          type="button"
          className={`history-toggle ${isExpanded ? "open" : ""}`}
          aria-label="Trip details"
          aria-expanded={isExpanded}
          onClick={() => setExpandedId(isExpanded ? null : item.id)}
        >
          <Icon name="chevron" size={16} />
        </button>
        {isExpanded && renderDetails(item)}
      </article>
    );
  };

  return (
    <main className="page history-page">
      <section className="page-heading history-head">
        <div>
          <p className="eyebrow">ACTIVITY · {isPassenger ? "PASSENGER" : "DRIVER"}</p>
          <h1>{isPassenger ? "Rides you've taken." : "Trips you've driven."}</h1>
          <p>
            {isPassenger
              ? "Only your passenger rides appear here. Tap a ride for driver, car and fare details."
              : "Only rides you drove appear here. Tap a trip for passenger and earnings details."}
          </p>
        </div>
        <div className="history-filter" role="group" aria-label="Filter history">
          {(
            [
              ["all", "All"],
              ["completed", "Completed"],
              ["cancelled", "Cancelled"],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              className={statusFilter === id ? "active" : ""}
              onClick={() => setStatusFilter(id)}
            >
              {label}
            </button>
          ))}
        </div>
      </section>

      <section className="history-summary" aria-label="History summary">
        <article>
          <small>{isPassenger ? "RIDES TAKEN" : "TRIPS DRIVEN"}</small>
          <strong>{completed.length}</strong>
        </article>
        <article>
          <small>{isPassenger ? "TOTAL PAID" : "TOTAL EARNED"}</small>
          <strong>₹{formatInr(isPassenger ? spent : earned)}</strong>
        </article>
        <article>
          <small>{isPassenger ? "SAVED WITH CARPOOLING" : "PASSENGERS CARRIED"}</small>
          <strong>
            {isPassenger ? `₹${formatInr(saved)}` : passengersCarried}
          </strong>
        </article>
        <article>
          <small>CO₂ AVOIDED</small>
          <strong>{co2.toFixed(1)} kg</strong>
        </article>
      </section>

      <div className="history-toolbar">
        <p>
          {modeTrips.length} {modeTrips.length === 1 ? "trip" : "trips"}
          {refreshing ? " · refreshing..." : ""}
        </p>
        <button
          type="button"
          onClick={() => {
            setRefreshing(true);
            void onRefreshTrips().finally(() => setRefreshing(false));
          }}
        >
          Refresh
        </button>
      </div>

      {modeTrips.length === 0 ? (
        <div className="history-empty">
          <span>
            <Icon name="clock" size={26} />
          </span>
          <h2>No {isPassenger ? "rides" : "driven trips"} yet</h2>
          <p>
            {isPassenger
              ? "Your completed and cancelled passenger rides will appear here with fares, drivers and savings."
              : "Trips you drive will appear here with earnings and passenger details."}
          </p>
          <div>
            {isPassenger ? (
              <Button onClick={onFindRide} icon="search">
                Find a Ride
              </Button>
            ) : (
              <Button onClick={onOfferRide} icon="plus">
                Offer a Ride
              </Button>
            )}
          </div>
        </div>
      ) : (
        <section className="history-list">{modeTrips.map(renderItem)}</section>
      )}

      <section className="history-cta">
        <div>
          <p className="eyebrow">PLAN AHEAD</p>
          <h2>{isPassenger ? "Ready for your next ride?" : "Filling seats again soon?"}</h2>
          <p>
            {isPassenger
              ? "Book a seat on a verified campus ride in a couple of taps."
              : "Publish your next commute and let matching passengers find you."}
          </p>
        </div>
        <div>
          {isPassenger ? (
            <Button onClick={onFindRide} icon="search">
              Find a Ride
            </Button>
          ) : (
            <Button onClick={onOfferRide} icon="plus">
              Offer a Ride
            </Button>
          )}
        </div>
      </section>
    </main>
  );
}
