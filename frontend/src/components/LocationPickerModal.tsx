import { useMemo, useState } from "react";
import CampusMap, {
  PRESET_STOPS,
  haversineRoadKm,
  type MapLocation,
} from "./CampusMap";
import { Button, Icon } from "./ui";

interface LocationPickerModalProps {
  target: "pickup" | "dropoff";
  pickup: MapLocation;
  dropoff: MapLocation;
  onApply: (target: "pickup" | "dropoff", location: MapLocation) => void;
  onClose: () => void;
}

export default function LocationPickerModal({
  target,
  pickup,
  dropoff,
  onApply,
  onClose,
}: LocationPickerModalProps) {
  const isPickup = target === "pickup";
  const [draft, setDraft] = useState<MapLocation>(
    isPickup ? pickup : dropoff
  );

  const nearbyStops = useMemo(
    () =>
      [...PRESET_STOPS]
        .sort((a, b) => haversineRoadKm(a, draft) - haversineRoadKm(b, draft))
        .slice(0, 4),
    [draft]
  );

  const draftPickup = isPickup ? draft : pickup;
  const draftDropoff = isPickup ? dropoff : draft;

  return (
    <div className="overlay location-overlay" onMouseDown={onClose}>
      <section
        className="location-modal"
        role="dialog"
        aria-modal="true"
        aria-label={`Select ${isPickup ? "pickup" : "drop-off"} point`}
        onMouseDown={(e) => e.stopPropagation()}
      >
        <div className="location-modal-head">
          <div>
            <p className="eyebrow">
              {isPickup ? "PICKUP POINT" : "DROP-OFF POINT"}
            </p>
            <h2>Pin your {isPickup ? "pickup" : "drop-off"} on the map</h2>
            <p>
              Tap anywhere on the map or drag the pin. Drivers along this
              corridor will be matched to the exact spot.
            </p>
          </div>
          <button
            type="button"
            className="icon-btn close-modal"
            aria-label="Close map picker"
            onClick={onClose}
          >
            <Icon name="close" />
          </button>
        </div>

        <div className="location-modal-map">
          <CampusMap
            pickup={draftPickup}
            dropoff={draftDropoff}
            onChangePickup={
              isPickup ? (loc) => setDraft(loc) : undefined
            }
            onChangeDropoff={
              !isPickup ? (loc) => setDraft(loc) : undefined
            }
            interactive
            compact
            selectMode={target}
          />
        </div>

        <div className="location-modal-stops">
          <span>NEARBY STOPS</span>
          <div>
            {nearbyStops.map((stop) => (
              <button
                key={stop.name}
                type="button"
                className={draft.name === stop.name ? "active" : ""}
                onClick={() => setDraft(stop)}
              >
                <Icon name="pin" size={12} />
                {stop.name}
              </button>
            ))}
          </div>
        </div>

        <div className="location-modal-foot">
          <div className="location-draft">
            <span className={`location-dot ${isPickup ? "start" : "end"}`}></span>
            <div>
              <small>{isPickup ? "PICKUP" : "DROP-OFF"}</small>
              <strong>{draft.name}</strong>
              <span>{draft.subtitle}</span>
            </div>
          </div>
          <div className="location-modal-actions">
            <Button variant="secondary" onClick={onClose}>
              Cancel
            </Button>
            <Button
              icon="check"
              onClick={() => {
                onApply(target, draft);
                onClose();
              }}
            >
              Use this {isPickup ? "pickup" : "drop-off"}
            </Button>
          </div>
        </div>
      </section>
    </div>
  );
}
