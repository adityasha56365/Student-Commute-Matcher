import { getFilledSeats, type OfferedRide, type RideRequest } from "../types/commute";
import type { TripsListResponse, UserOut } from "../types/api";
import { Button, Icon } from "./ui";

function greetingForNow(): string {
  const hour = new Date().getHours();
  if (hour < 12) return "Good morning";
  if (hour < 17) return "Good afternoon";
  return "Good evening";
}

interface DriverHomeProps {
  user: UserOut;
  offeredRides: OfferedRide[];
  requests: RideRequest[];
  trips: TripsListResponse | null;
  onOpenOffer: () => void;
  onOpenRequests: () => void;
  onOpenHistory: () => void;
}

export default function DriverHome({
  user,
  offeredRides,
  requests,
  trips,
  onOpenOffer,
  onOpenRequests,
  onOpenHistory,
}: DriverHomeProps) {
  const firstName = user.full_name.split(" ")[0] || user.full_name;
  const pending = requests.filter((r) => r.status === "pending");
  const accepted = requests.filter((r) => r.status === "accepted");
  const openSeats = offeredRides.reduce(
    (total, ride) =>
      total + Math.max(ride.totalSeats - getFilledSeats(ride.id, accepted), 0),
    0
  );
  const completedDriverTrips =
    trips?.completed.filter((trip) => trip.role === "driver") ?? [];
  const earned = completedDriverTrips.reduce(
    (total, trip) => total + Number(trip.total_fare_inr ?? trip.fare_inr ?? 0),
    0
  );
  const liveRides = offeredRides.filter((ride) => !ride.paused);

  return (
    <main className="page driver-page">
      <section className="welcome-row driver-welcome">
        <div>
          <p className="eyebrow">DRIVER MODE · EARN ON YOUR ROUTE</p>
          <h1>
            {greetingForNow()}, {firstName}.
          </h1>
          <p>Offer your empty seats, approve riders and keep every trip full.</p>
        </div>
        <span className="driver-status-chip">
          <Icon name="shield" size={15} />
          Verified driver
        </span>
      </section>

      <section className="driver-stats" aria-label="Driver summary">
        <article>
          <span className="driver-stat-icon">
            <Icon name="wallet" size={18} />
          </span>
          <small>WALLET</small>
          <strong>₹{Number(user.wallet_balance_inr ?? 0).toFixed(0)}</strong>
          <em>₹{earned} earned all-time</em>
        </article>
        <article>
          <span className="driver-stat-icon">
            <Icon name="inbox" size={18} />
          </span>
          <small>PENDING REQUESTS</small>
          <strong>{pending.length}</strong>
          <em>{pending.length === 0 ? "All caught up" : "Waiting for your reply"}</em>
        </article>
        <article>
          <span className="driver-stat-icon">
            <Icon name="users" size={18} />
          </span>
          <small>OPEN SEATS</small>
          <strong>{openSeats}</strong>
          <em>{liveRides.length} live rides</em>
        </article>
        <article>
          <span className="driver-stat-icon">
            <Icon name="car" size={18} />
          </span>
          <small>TRIPS DRIVEN</small>
          <strong>{completedDriverTrips.length}</strong>
          <button type="button" onClick={onOpenHistory}>
            View history
          </button>
        </article>
      </section>

      <section className="driver-actions">
        <Button icon="plus" onClick={onOpenOffer} className="driver-action-primary">
          Offer a Ride
        </Button>
        <button type="button" className="driver-action-secondary" onClick={onOpenRequests}>
          <Icon name="inbox" size={18} />
          <span>Ride Requests</span>
          {pending.length > 0 && <b>{pending.length}</b>}
        </button>
      </section>

      <section className="driver-panels">
        <article className="driver-panel">
          <header>
            <h2>Your rides</h2>
            <button type="button" onClick={onOpenRequests}>
              Manage
            </button>
          </header>
          {offeredRides.length === 0 ? (
            <p className="driver-empty">
              You have no published rides. Offer a seat and start earning.
            </p>
          ) : (
            <div className="driver-ride-list">
              {offeredRides.slice(0, 3).map((ride) => {
                const rideRequests = requests.filter((r) => r.rideId === ride.id);
                const pendingForRide = rideRequests.filter(
                  (r) => r.status === "pending"
                ).length;
                const filled = getFilledSeats(ride.id, accepted);
                return (
                  <div className="driver-ride-row" key={ride.id}>
                    <div className="driver-ride-time">
                      <strong>{ride.departureTime.split(" ")[0]}</strong>
                      <span>{ride.departureTime.split(" ")[1]}</span>
                      <small>{ride.dateLabel}</small>
                    </div>
                    <div className="driver-ride-route">
                      <strong>
                        {ride.origin} → {ride.destination}
                      </strong>
                      <small>
                        {ride.originDetail} · {ride.vehicleType}
                        {ride.airConditioned ? " · AC" : ""}
                      </small>
                    </div>
                    <div className="driver-ride-meta">
                      <span className={ride.paused ? "paused" : ""}>
                        {ride.paused ? "Paused" : `${filled}/${ride.totalSeats} seats`}
                      </span>
                      {pendingForRide > 0 && <b>{pendingForRide} new</b>}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </article>

        <article className="driver-panel">
          <header>
            <h2>Requests waiting</h2>
            <button type="button" onClick={onOpenRequests}>
              Open hub
            </button>
          </header>
          {pending.length === 0 ? (
            <p className="driver-empty">
              No pending requests right now. We’ll alert you when someone matches
              your route.
            </p>
          ) : (
            <div className="driver-request-list">
              {pending.slice(0, 3).map((request) => (
                <div className="driver-request-row" key={request.id}>
                  <span className={`avatar ${request.requesterTone}`}>
                    {request.requesterInitials}
                  </span>
                  <div>
                    <strong>{request.requesterName}</strong>
                    <small>
                      {request.pickupPoint} · {request.seatsRequested} seat
                      {request.seatsRequested === 1 ? "" : "s"} · +
                      {request.detourKm.toFixed(1)} km
                    </small>
                  </div>
                  <span className="driver-request-score">{request.matchScore}%</span>
                </div>
              ))}
            </div>
          )}
        </article>
      </section>

      <section className="driver-footnote">
        <Icon name="leaf" size={18} />
        <p>
          Each filled seat keeps another car off the campus corridor. Fares are
          settled through your CommuteX wallet.
        </p>
      </section>
    </main>
  );
}
