// The toolbar: what each tool does, its keyboard shortcut and its hint. The input
// layer reads this table; the page builds its buttons from it, so the two never drift.

export const TOOLS = [
  { id: 'grab',   label: 'Grab',   key: '1', hint: 'Drag parts around. Throw them!' },
  { id: 'ball',   label: 'Ball',   key: '2', hint: 'Click to drop a bouncy rubber ball.' },
  { id: 'box',    label: 'Box',    key: '3', hint: 'Click to drop a wooden box.' },
  { id: 'plank',  label: 'Plank',  key: '4', hint: 'Drag from one end to the other to lay a plank. Ends nail onto what they touch.' },
  { id: 'wheel',  label: 'Wheel',  key: '5', hint: 'Click to drop a wheel. Drop it on a plank to pin an axle.' },
  { id: 'stone',  label: 'Stone',  key: '6', hint: 'Click to drop a heavy stone block.' },
  { id: 'bomb',   label: 'Bomb',   key: '7', hint: 'Click to blast. Breaks joints, sends parts flying.' },
  { id: 'erase',  label: 'Erase',  key: '8', hint: 'Click a part to remove it.' },
];

export const TOOL_IDS = TOOLS.map((t) => t.id);

export function toolById(id) {
  return TOOLS.find((t) => t.id === id) ?? TOOLS[0];
}
