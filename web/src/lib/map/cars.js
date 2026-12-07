/**
 * Each person's car on the Map (D446): a name they choose, a drawn shape, a colour. A person who
 * hasn't picked a colour gets one from their id, so two cars don't look alike.
 */
export const SHAPES = [
  { key: 'suv', label: 'SUV' },
  { key: 'sedan', label: 'Sedan' },
  { key: 'hatchback', label: 'Hatchback' },
  { key: 'truck', label: 'Truck' },
  { key: 'van', label: 'Van' },
  { key: 'ev_crossover', label: 'Electric crossover' },
];
// The last, Stealth Grey: a dark metallic grey, as on a Model Y (D463).
export const COLORS = ['#0a84ff', '#ff375f', '#30d158', '#ff9f0a', '#bf5af2', '#64d2ff', '#f2f2f7', '#3a3a3c', '#4b5056'];

export const carColor = (person) => person?.car_color ?? COLORS[((person?.id ?? 1) - 1) % 6];
export const carLabel = (person) => person?.car_name || SHAPES.find((s) => s.key === (person?.car_shape ?? 'suv'))?.label || 'Car';
