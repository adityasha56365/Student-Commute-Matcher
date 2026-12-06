import type { MatchCardOut } from "../types/api";
import { Button, Icon } from "./ui";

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

function formatInr(value: string | number): string {
  const num = Number(value);
  if (Number.isNaN(num)) return String(value);
  return Math.round(num).toLocaleString("en-IN");
}

interface MatchCardProps {
  match: MatchCardOut;
  pickupName: string;
  dropoffName: string;
  onRequest: () => void;
  requesting: boolean;
  requested: boolean;
}

export default function MatchCard({
  match,
  pickupName,
  dropoffName,
  onRequest,
  requesting,
  requested,
}: MatchCardProps) {
  const fare = Number(match.fare_inr ?? 50);
  const vehicle = match.vehicle_type === "bike" ? "Bike" : "Car";

  return (
    <article className="match-card">
      <div className="match-head">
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
        <div className="person">
          <h3>
            {match.driver.full_name}
            <b className="match-badge">{match.match_score}% match</b>
          </h3>
          <p>
            {match.driver.campus_name.replace(" Campus", "")} student ·{" "}
            {match.driver.shared_trips_count} shared trips · {vehicle}
            {match.has_ac ? " · AC" : ""} · {formatPublishedAgo(match.created_at)}
          </p>
        </div>
        <div className="match-price">
          <strong>₹{formatInr(fare)}</strong>
          <small>per seat</small>
        </div>
      </div>

      <div className="mini-route">
        <span></span>
        <strong>{pickupName || match.origin_name}</strong>
        <i></i>
        <Icon name="car" size={15} />
        <i></i>
        <span></span>
        <strong>{(dropoffName || match.destination_name).replace(" Campus", "")}</strong>
        <b>{match.departure_label}</b>
      </div>

      <div className="match-chips">
        <span className="strong">{match.route_overlap_pct}% route overlap</span>
        <span>{match.time_diff_minutes} min apart</span>
        <span>+{match.detour_km.toFixed(1)} km detour</span>
        <span>
          {match.available_seats} seat{match.available_seats === 1 ? "" : "s"} left
        </span>
      </div>

      <div className="match-footer">
        <span className="match-saving">
          <Icon name="leaf" size={14} />
          Save ₹{formatInr(match.estimated_saving_inr)} vs solo
        </span>
        <Button
          variant={requested ? "secondary" : "primary"}
          icon={requested ? "check" : undefined}
          onClick={onRequest}
          disabled={requested || requesting}
        >
          {requested ? "Requested" : requesting ? "Sending..." : "Book seat"}
        </Button>
      </div>
    </article>
  );
}
