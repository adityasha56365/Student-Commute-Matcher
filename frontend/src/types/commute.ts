export type RequestStatus = "pending" | "accepted" | "rejected";

export interface LiveRideRequest {
  id: string;
  originName: string;
  destinationName: string;
  departureTime: string;
  createdAt: number;
  driversNotified: number;
  viewedBy: number;
  interested: number;
  status: "searching" | "responses";
}

export type AvatarTone = "green" | "sand" | "blue";

export interface OfferedRide {
  id: string;
  origin: string;
  originDetail: string;
  destination: string;
  destinationDetail: string;
  dateLabel: string;
  departureTime: string;
  vehicleType: "Car" | "Bike";
  totalSeats: number;
  maxDetourKm: number;
  pickupFlexibilityMin: number;
  airConditioned: boolean;
  paused: boolean;
}

export interface RideRequest {
  id: string;
  rideId: string;
  requesterName: string;
  requesterInitials: string;
  requesterTone: AvatarTone;
  requesterProfilePicture?: string | null;
  requesterEmail?: string | null;
  requesterPhone?: string | null;
  department: string;
  sharedTripsCount: number;
  pickupPoint: string;
  detourKm: number;
  overlapPercent: number;
  matchScore: number;
  seatsRequested: number;
  requestedAt: string;
  note: string;
  status: RequestStatus;
  estimatedShareSaving: number;
}

export const INITIAL_OFFERED_RIDES: OfferedRide[] = [
  {
    id: "ride-palampur-morning",
    origin: "Palampur",
    originDetail: "Near Neugal Café",
    destination: "RBU Campus",
    destinationDetail: "Main Gate",
    dateLabel: "Today",
    departureTime: "08:00 AM",
    vehicleType: "Car",
    totalSeats: 3,
    maxDetourKm: 2,
    pickupFlexibilityMin: 10,
    airConditioned: true,
    paused: false,
  },
  {
    id: "ride-palampur-evening",
    origin: "RBU Campus",
    originDetail: "North Gate",
    destination: "Palampur",
    destinationDetail: "Bus Stand",
    dateLabel: "Tomorrow",
    departureTime: "05:15 PM",
    vehicleType: "Car",
    totalSeats: 2,
    maxDetourKm: 2,
    pickupFlexibilityMin: 15,
    airConditioned: true,
    paused: false,
  },
];

export const INITIAL_RIDE_REQUESTS: RideRequest[] = [
  {
    id: "req-1",
    rideId: "ride-palampur-morning",
    requesterName: "Riya Verma",
    requesterInitials: "RV",
    requesterTone: "green",
    department: "B.Tech CSE · 3rd Yr",
    sharedTripsCount: 14,
    pickupPoint: "Holta Camp Gate",
    detourKm: 0.7,
    overlapPercent: 94,
    matchScore: 92,
    seatsRequested: 1,
    requestedAt: "12 min ago",
    note: "Ready at the main gate by 08:03 AM with a light backpack.",
    status: "pending",
    estimatedShareSaving: 42,
  },
  {
    id: "req-2",
    rideId: "ride-palampur-morning",
    requesterName: "Siddharth Rana",
    requesterInitials: "SR",
    requesterTone: "sand",
    department: "MBA · 1st Yr",
    sharedTripsCount: 8,
    pickupPoint: "Bhawarna Bazaar",
    detourKm: 1.4,
    overlapPercent: 86,
    matchScore: 84,
    seatsRequested: 1,
    requestedAt: "24 min ago",
    note: "Heading for 9 AM lab, flexible by 10 mins if needed.",
    status: "pending",
    estimatedShareSaving: 38,
  },
  {
    id: "req-3",
    rideId: "ride-palampur-evening",
    requesterName: "Ananya Katoch",
    requesterInitials: "AK",
    requesterTone: "blue",
    department: "BBA · 2nd Yr",
    sharedTripsCount: 11,
    pickupPoint: "Nagrota Bagwan Turn",
    detourKm: 0.9,
    overlapPercent: 91,
    matchScore: 89,
    seatsRequested: 1,
    requestedAt: "1 hr ago",
    note: "Returning after afternoon classes, can meet right at North Gate.",
    status: "pending",
    estimatedShareSaving: 40,
  },
  {
    id: "req-4",
    rideId: "ride-palampur-morning",
    requesterName: "Karan Thakur",
    requesterInitials: "KT",
    requesterTone: "blue",
    department: "B.Tech ME · 3rd Yr",
    sharedTripsCount: 19,
    pickupPoint: "Maranda Chowk",
    detourKm: 0.5,
    overlapPercent: 95,
    matchScore: 93,
    seatsRequested: 1,
    requestedAt: "35 min ago",
    note: "Waiting near Maranda Petrol Pump by 08:05 AM.",
    status: "accepted",
    estimatedShareSaving: 45,
  },
  {
    id: "req-5",
    rideId: "ride-palampur-evening",
    requesterName: "Devansh Gill",
    requesterInitials: "DG",
    requesterTone: "sand",
    department: "B.Tech ECE · 4th Yr",
    sharedTripsCount: 6,
    pickupPoint: "Kangra Bypass",
    detourKm: 3.1,
    overlapPercent: 72,
    matchScore: 68,
    seatsRequested: 1,
    requestedAt: "Yesterday",
    note: "Need drop near Kangra Bypass crossing.",
    status: "rejected",
    estimatedShareSaving: 30,
  },
];

export function getFilledSeats(rideId: string, requests: RideRequest[]): number {
  return requests
    .filter((req) => req.rideId === rideId && req.status === "accepted")
    .reduce((sum, req) => sum + req.seatsRequested, 0);
}
