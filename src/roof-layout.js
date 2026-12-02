// Renderer-free seat coordinates shared by the scene and room authority.
// Positions are feet on the deck; eyeHeight is added only by the local camera.
export const ROOFTOP_SEATS = Object.freeze([
  { id: 'garden-left', position: [2.2, 7.66, 5.81], eyeHeight: 1.22, yaw: 0, kind: 'garden' },
  { id: 'garden-right', position: [3.08, 7.66, 5.83], eyeHeight: 1.22, yaw: 0, kind: 'garden' },
  { id: 'terrace-left', position: [9, 7.66, -1.65], eyeHeight: 1.22, yaw: 0, kind: 'terrace' },
  { id: 'terrace-right', position: [10.5, 7.66, -1.65], eyeHeight: 1.22, yaw: 0, kind: 'terrace' },
].map(seat => Object.freeze({ ...seat, position: Object.freeze(seat.position) })));

export const getRooftopSeat = id => ROOFTOP_SEATS.find(seat => seat.id === id) ?? null;

// Garden seats remain valid legacy room poses, but only the outdoor pair can
// watch or trigger fireworks. Use feet coordinates, never the camera eye.
export const FIREWORKS_SEATS = Object.freeze(ROOFTOP_SEATS.filter(seat => seat.kind === 'terrace'));
export function isFireworksSeatPose(pose) {
  if (!pose?.active || pose.zone !== 'roof' || !pose.seated || !Array.isArray(pose.position) || pose.position.length !== 3 || !pose.position.every(Number.isFinite)) return false;
  const candidates = pose.seatId == null ? FIREWORKS_SEATS : FIREWORKS_SEATS.filter(seat => seat.id === pose.seatId);
  return candidates.some(seat => Math.hypot(pose.position[0] - seat.position[0], pose.position[2] - seat.position[2]) <= .4 && Math.abs(pose.position[1] - seat.position[1]) <= .35);
}
