import { useEffect, useState } from "react";
import { api } from "../api/client";
import type { DriverProfileOut, MatchCardOut } from "../types/api";
import { Button, Icon, type IconName } from "./ui";

type PaymentMethod = "upi" | "wallet" | "cash";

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

interface DriverBookingModalProps {
  match: MatchCardOut;
  pickupName: string;
  dropoffName: string;
  backendConnected: boolean;
  alreadyRequested: boolean;
  walletBalance: number;
  onClose: () => void;
  onConfirmBooking: (
    match: MatchCardOut,
    seatsRequested: number,
    paymentMethod: string
  ) => Promise<void>;
}

export default function DriverBookingModal({
  match,
  pickupName,
  dropoffName,
  backendConnected,
  alreadyRequested,
  walletBalance,
  onClose,
  onConfirmBooking,
}: DriverBookingModalProps) {
  const [profile, setProfile] = useState<DriverProfileOut | null>(null);
  const [loading, setLoading] = useState(backendConnected);
  const [seatsRequested, setSeatsRequested] = useState(1);
  const [submitting, setSubmitting] = useState(false);
  const [payment, setPayment] = useState<PaymentMethod>("upi");
  const [showFare, setShowFare] = useState(false);
  const [showReviews, setShowReviews] = useState(false);

  useEffect(() => {
    if (!backendConnected) {
      setProfile({
        id: match.driver.id,
        full_name: match.driver.full_name,
        initials: match.driver.initials,
        email: "verified.driver@rbu.ac.in",
        phone: "+91 98160 44210",
        bio: "Verified campus commuter.",
        profession: "student",
        campus_name: match.driver.campus_name,
        department: "B.Tech",
        academic_year: "3rd Year",
        student_verification_status: "verified",
        driver_verification_status: match.driver.is_verified ? "verified" : "pending",
        is_suspended: false,
        is_banned: false,
        rating_avg: 4.8,
        rating_count: 12,
        negative_report_count: 0,
        shared_trips_count: match.driver.shared_trips_count,
        completed_rides_count: match.driver.shared_trips_count,
        vehicles: [
          {
            id: "veh-preview",
            vehicle_type: match.vehicle_type,
            label: match.vehicle_type === "bike" ? "Commuter Bike" : "Sedan / Hatchback",
            registration_number: "HP 37 Verified",
            total_passenger_capacity: match.total_seats,
            has_ac: match.has_ac,
            is_default: true,
          },
        ],
        feedbacks: [
          {
            id: "fb-preview-1",
            trip_id: "tr-preview-1",
            driver_id: match.driver.id,
            passenger_id: "pass-preview-1",
            passenger_name: "Riya S.",
            passenger_initials: "RS",
            rating: 5,
            comment: "On time, polite and drove carefully through the market stretch.",
            is_negative_report: false,
            report_reason: null,
            created_at: new Date(Date.now() - 3 * 86400000).toISOString(),
          },
          {
            id: "fb-preview-2",
            trip_id: "tr-preview-2",
            driver_id: match.driver.id,
            passenger_id: "pass-preview-2",
            passenger_name: "Kabir M.",
            passenger_initials: "KM",
            rating: 4,
            comment: "Good company, waited a couple of minutes at the gate.",
            is_negative_report: false,
            report_reason: null,
            created_at: new Date(Date.now() - 9 * 86400000).toISOString(),
          },
          {
            id: "fb-preview-3",
            trip_id: "tr-preview-3",
            driver_id: match.driver.id,
            passenger_id: "pass-preview-3",
            passenger_name: "Sana T.",
            passenger_initials: "ST",
            rating: 5,
            comment: "Clean car with AC, dropped me right at the library block.",
            is_negative_report: false,
            report_reason: null,
            created_at: new Date(Date.now() - 16 * 86400000).toISOString(),
          },
        ],
      });
      setLoading(false);
      return;
    }

    setLoading(true);
    api
      .getDriverProfile(match.driver.id)
      .then((data) => setProfile(data))
      .catch(() => setProfile(null))
      .finally(() => setLoading(false));
  }, [backendConnected, match]);

  const farePerSeat = Number(match.fare_inr ?? 50);
  const totalFare = farePerSeat * seatsRequested;
  const defaultVehicle =
    profile?.vehicles?.find((v) => v.is_default) ?? profile?.vehicles?.[0];
  const vehicleType = (defaultVehicle?.vehicle_type ?? match.vehicle_type).toLowerCase();
  const vehicleSeats = defaultVehicle?.total_passenger_capacity ?? match.total_seats;
  const luggage = vehicleType === "bike" ? "1 backpack" : "2 bags";
  const ratingLabel =
    profile && profile.rating_count > 0
      ? profile.rating_avg.toFixed(1)
      : null;
  const reviewCount = profile?.rating_count ?? 0;
  const feedBacks = profile?.feedbacks ?? [];

  const paymentOptions: {
    id: PaymentMethod;
    label: string;
    short: string;
    icon: IconName;
  }[] = [
    { id: "upi", label: "UPI", short: "Pay after approval", icon: "wallet" },
    {
      id: "wallet",
      label: "Wallet",
      short: `₹${Math.round(walletBalance)}`,
      icon: "shield",
    },
    { id: "cash", label: "Cash", short: "On boarding", icon: "user" },
  ];
  const walletShort = walletBalance < totalFare;
  const paymentLabel =
    paymentOptions.find((option) => option.id === payment)?.label ?? "UPI";

  useEffect(() => {
    if (payment === "wallet" && walletShort) setPayment("upi");
  }, [payment, walletShort]);

  const handleBook = () => {
    if (alreadyRequested || submitting) return;
    setSubmitting(true);
    onClose();
    void onConfirmBooking(match, seatsRequested, paymentLabel);
  };

  return (
    <div className="overlay rebalance-overlay" onMouseDown={onClose}>
      <section
        className="rebalance-modal booking-profile-modal booking-compact"
        onMouseDown={(e) => e.stopPropagation()}
      >
        <button type="button" className="icon-btn close-modal" onClick={onClose}>
          <Icon name="close" />
        </button>

        {loading ? (
          <div style={{ padding: "28px 0", textAlign: "center", color: "var(--muted)", fontSize: 13 }}>
            Loading driver profile...
          </div>
        ) : (
          <>
            {/* Driver identity: rating beside name, completed rides next to it */}
            <div className="bk-head">
              <div className={`pv-avatar ${match.driver.avatar_tone}`}>
                {match.driver.profile_picture ? (
                  <img
                    src={match.driver.profile_picture}
                    alt={profile?.full_name ?? match.driver.full_name}
                    style={{ width: "100%", height: "100%", borderRadius: "50%", objectFit: "cover" }}
                  />
                ) : (
                  profile?.initials ?? match.driver.initials
                )}
              </div>
              <div className="bk-identity">
                <div className="bk-name-row">
                  <h2>{profile?.full_name ?? match.driver.full_name}</h2>
                  <span className="bk-chip rating">
                    <Icon name="spark" size={11} />
                    {ratingLabel ?? "New"}
                    {ratingLabel && <em>({reviewCount})</em>}
                  </span>
                  <span className="bk-chip trips">
                    <Icon name="route" size={11} />
                    {profile?.completed_rides_count ?? match.driver.shared_trips_count} rides
                  </span>
                </div>
                <p className="bk-meta">
                  {profile?.campus_name ?? match.driver.campus_name}
                  {profile?.department ? ` · ${profile.department}` : ""}
                  {profile?.profession ? ` · ${profile.profession.replace("_", " ")}` : ""}
                </p>
                <div className="bk-subline">
                  {(profile?.driver_verification_status === "verified" ||
                    match.driver.is_verified) && (
                    <span className="bk-verified">
                      <Icon name="shield" size={11} /> Verified driver
                    </span>
                  )}
                  <span>{profile?.email || "Not provided"}</span>
                  <span>·</span>
                  <span>{profile?.phone || "Not provided"}</span>
                </div>
              </div>
            </div>

            {/* Route + seats at the top */}
            <div className="bk-route">
              <div className="bk-route-info">
                <div className="bk-route-line">
                  <i className="bk-dot" />
                  <span>{pickupName}</span>
                  <Icon name="arrow" size={13} />
                  <i className="bk-dot end" />
                  <span>{dropoffName}</span>
                </div>
                <small>
                  Departs {match.departure_label} · +{match.detour_km.toFixed(1)} km detour ·{" "}
                  {formatPublishedAgo(match.created_at)}
                </small>
              </div>
              <label className="bk-seat-pick">
                <span>Seats</span>
                <select
                  value={seatsRequested}
                  onChange={(e) => setSeatsRequested(Number(e.target.value))}
                  aria-label="Seats to book"
                >
                  {Array.from(
                    { length: Math.min(4, Math.max(1, match.available_seats)) },
                    (_, i) => i + 1
                  ).map((n) => (
                    <option key={n} value={n}>
                      {n} {n === 1 ? "seat" : "seats"}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            {/* Vehicle, seats and luggage in one strip */}
            <div className="bk-vehicle">
              <span className="bk-vehicle-name">
                <Icon name="car" size={14} />
                <strong>
                  {defaultVehicle?.label ??
                    `${match.vehicle_type === "bike" ? "Bike" : "Car"}`}
                </strong>
                <em>{vehicleType.toUpperCase()}</em>
              </span>
              <span>{vehicleSeats} seats</span>
              <span>{defaultVehicle?.has_ac ?? match.has_ac ? "AC" : "Non-AC"}</span>
              <span>
                <Icon name="inbox" size={12} /> {luggage}
              </span>
              {defaultVehicle?.registration_number && (
                <span className="bk-reg">{defaultVehicle.registration_number}</span>
              )}
            </div>

            {/* Payment: one compact row */}
            <div className="bk-pay">
              <span className="bk-pay-label">Pay with</span>
              <div className="bk-pay-pills" role="group" aria-label="Payment method">
                {paymentOptions.map((option) => {
                  const disabled = option.id === "wallet" && walletShort;
                  const active = payment === option.id;
                  return (
                    <button
                      key={option.id}
                      type="button"
                      className={`bk-pay-pill ${active ? "active" : ""}`}
                      aria-pressed={active}
                      disabled={disabled}
                      onClick={() => setPayment(option.id)}
                      title={disabled ? "Not enough wallet balance" : option.short}
                    >
                      <Icon name={active ? "check" : option.icon} size={13} />
                      <strong>{option.label}</strong>
                      <small>{disabled ? "Low balance" : option.short}</small>
                    </button>
                  );
                })}
              </div>
              <p className="bk-pay-note">
                {payment === "upi"
                  ? "UPI collect request is sent after the driver accepts. Nothing charged now."
                  : payment === "wallet"
                    ? `₹${Math.round(totalFare)} held from wallet, settled after the ride.`
                    : `Pay ₹${Math.round(totalFare)} to the driver when you board.`}
              </p>
            </div>

            {/* Fare line, expandable details */}
            <div className="bk-fare">
              <div className="bk-fare-line">
                <span>
                  ₹{Math.round(farePerSeat)}/seat × {seatsRequested}{" "}
                  {seatsRequested === 1 ? "seat" : "seats"}
                </span>
                <span className="bk-fare-zero">₹0 hidden fees</span>
                <button type="button" onClick={() => setShowFare((v) => !v)} aria-expanded={showFare}>
                  Fare details
                  <Icon name="chevron" size={12} />
                </button>
              </div>
              {showFare && (
                <div className="bk-fare-details">
                  {match.pricing_breakdown && (
                    <>
                      <div>
                        <span>
                          Dynamic pricing ({match.vehicle_type.toUpperCase()} ·{" "}
                          {match.pricing_breakdown.distance_km} km)
                        </span>
                        <span>
                          Rs {match.pricing_breakdown.base_fare_inr} + Rs{" "}
                          {match.pricing_breakdown.per_km_rate_inr}/km
                        </span>
                      </div>
                      <div>
                        <span>
                          Terrain ({match.pricing_breakdown.terrain_type.replace("_", " ")}) ·
                          Weather ({match.pricing_breakdown.weather_condition.replace("_", " ")})
                        </span>
                        <span>
                          ×{match.pricing_breakdown.terrain_multiplier} · ×
                          {match.pricing_breakdown.weather_multiplier}
                        </span>
                      </div>
                    </>
                  )}
                  <div>
                    <span>Fare per seat</span>
                    <span>₹{Math.round(farePerSeat)}</span>
                  </div>
                  <div>
                    <span>Platform / hidden fees</span>
                    <span>₹0</span>
                  </div>
                  <p>
                    Cancelling within 15 min of departure or after 2.5+ km travelled incurs a
                    convenience fee (Rs 25 or 20% of fare).
                  </p>
                </div>
              )}
            </div>

            {/* Reviews at the bottom, behind a toggle */}
            <div className="bk-reviews">
              <button
                type="button"
                className="bk-reviews-toggle"
                aria-expanded={showReviews}
                onClick={() => setShowReviews((v) => !v)}
              >
                <span className="bk-section-label">Passenger reviews</span>
                <span className="bk-reviews-summary">
                  {ratingLabel ? `★ ${ratingLabel} · ${reviewCount} reviews` : "No reviews yet"}
                </span>
                <Icon name="chevron" size={13} />
              </button>
              {showReviews &&
                (feedBacks.length === 0 ? (
                  <p className="bk-review-empty">No passenger reviews yet for this driver.</p>
                ) : (
                  <div className="bk-review-list">
                    {feedBacks.map((fb) => (
                      <article key={fb.id} className="bk-review-item">
                        <div>
                          <strong>{fb.passenger_name}</strong>
                          <span>★ {fb.rating}/5</span>
                        </div>
                        {fb.comment && <p>{fb.comment}</p>}
                      </article>
                    ))}
                  </div>
                ))}
            </div>

            {/* Sticky confirm footer */}
            <div className="bk-footer">
              <div className="bk-total">
                <small>Total</small>
                <strong>₹{Math.round(totalFare)}</strong>
              </div>
              <div className="bk-footer-actions">
                <Button variant="secondary" onClick={onClose}>
                  Cancel
                </Button>
                <Button disabled={alreadyRequested || submitting} onClick={() => void handleBook()}>
                  {alreadyRequested
                    ? "Already Requested"
                    : submitting
                      ? "Confirming..."
                      : `Confirm booking · ₹${Math.round(totalFare)}`}
                </Button>
              </div>
            </div>
          </>
        )}
      </section>
    </div>
  );
}
