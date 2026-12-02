// Renderer-free seat coordinates shared by the scene and room authority.
// Positions are feet on the deck; eyeHeight is added only by the local camera.
export const ROOFTOP_SEATS = Object.freeze([
  { id: 'garden-left', position: [2.2, 7.66, 5.81], eyeHeight: 1.22, yaw: 0, kind: 'garden' },
  { id: 'garden-right', position: [3.08, 7.66, 5.83], eyeHeight: 1.22, yaw: 0, kind: 'garden' },
  { id: 'terrace-left', position: [9, 7.66, -1.65], eyeHeight: 1.22, yaw: 0, kind: 'terrace' },
  { id: 'terrace-right', position: [10.5, 7.66, -1.65], eyeHeight: 1.22, yaw: 0, kind: 'terrace' },
].map(seat => Object.freeze({ ...seat, position: Object.freeze(seat.position) })));

export const getRooftopSeat = id => ROOFTOP_SEATS.find(seat => seat.id === id) ?? null;
