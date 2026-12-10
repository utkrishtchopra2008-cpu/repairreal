// Product component catalog shared by the web app and the Edge Functions.
// Plain TypeScript with no runtime-specific imports, so both Vite and Deno can load it.
//
// Honesty rules for this file:
//  * Specifications carry the URL they were taken from.
//  * Components are the standard parts of a front-loading washing machine.
//    Their positions in the diagram are schematic, not an exact teardown.
//  * Nothing here is a confirmed fault; symptoms and causes are "commonly reported".

export type ProductCategory =
  | "washing_machine" | "dishwasher" | "refrigerator" | "dryer" | "oven"
  | "microwave" | "television" | "laptop" | "smartphone" | "other";

export const CATEGORY_LABELS: Record<ProductCategory, string> = {
  washing_machine: "Washing machine",
  dishwasher: "Dishwasher",
  refrigerator: "Refrigerator",
  dryer: "Tumble dryer",
  oven: "Oven",
  microwave: "Microwave",
  television: "Television",
  laptop: "Laptop",
  smartphone: "Smartphone",
  other: "Other",
};

export interface SourceRef {
  label: string;
  url?: string;
}

export interface CatalogComponent {
  id: string;
  name: string;
  /** What the component does. */
  purpose: string;
  /** How it contributes to the machine's operation. */
  operation: string;
  /** Other component ids it works with. */
  interactsWith: string[];
  symptoms: string[];
  failureReasons: string[];
  /** Plain-language safety note shown with the component. */
  safety?: string;
  provenance: "typical-for-type";
  sources: SourceRef[];
}

export interface CatalogSpec {
  label: string;
  value: string;
  source: SourceRef;
}

export interface CatalogModel {
  id: string;
  brand: string;
  model: string;
  family: string;
  category: ProductCategory;
  /** Model strings that should resolve to this entry (normalised before comparing). */
  aliases: string[];
  specs: CatalogSpec[];
  references: SourceRef[];
  architectureNote: string;
  components: CatalogComponent[];
}

const BOSCH_SPEC: SourceRef = {
  label: "Bosch spec sheet WAN28281GB (en-GB)",
  url: "https://media3.bosch-home.com/Documents/specsheet/en-GB/WAN28281GB.pdf",
};
const BOSCH_PAGE: SourceRef = {
  label: "Bosch UK product page WAN28281GB",
  url: "https://www.bosch-home.co.uk/en/product/WAN28281GB",
};
const TYPICAL: SourceRef = {
  label: "General front-loading washing machine architecture (RepairPassport reference notes). Confirm against your user manual.",
};

export const COMPONENT_IDS = [
  "drum", "door_seal", "door_lock", "counterweight", "suspension", "bearings",
  "motor", "drive_belt", "heater", "level_sensor", "inlet_valve", "control_board",
  "drain_pump", "drain_hose",
] as const;
export type ComponentId = (typeof COMPONENT_IDS)[number];

const FRONT_LOADER_COMPONENTS: CatalogComponent[] = [
  {
    id: "drum",
    name: "Drum and outer tub",
    purpose: "The perforated stainless-steel drum holds the laundry and turns inside a sealed outer tub that holds the wash water.",
    operation: "During washing the drum turns slowly so lifter paddles tumble the load through the water. During spin it turns fast and water is thrown out through the perforations into the tub, where the drain pump removes it.",
    interactsWith: ["bearings", "drive_belt", "suspension", "door_seal", "heater"],
    symptoms: ["Scraping or knocking noise as the drum turns", "Drum moves by hand but does not turn in a programme", "Objects (coins, underwire) caught between drum and tub"],
    failureReasons: ["Foreign objects trapped between drum and tub", "Worn drum bearings letting the drum drop and rub", "Damaged drum spider (the rear support) on high-mileage machines"],
    provenance: "typical-for-type",
    sources: [TYPICAL],
  },
  {
    id: "door_seal",
    name: "Door seal (bellows gasket)",
    purpose: "A rubber bellows that seals the gap between the door glass and the tub opening so water stays inside.",
    operation: "It flexes as the tub moves on its suspension while keeping a watertight seal with the closed door.",
    interactsWith: ["drum", "door_lock"],
    symptoms: ["Water on the floor in front of the machine", "Mould or odour in the folds of the seal", "Visible tears or splits"],
    failureReasons: ["Tears from sharp objects or overloading", "Perished rubber with age", "Debris trapped in the folds preventing a seal"],
    provenance: "typical-for-type",
    sources: [TYPICAL],
  },
  {
    id: "door_lock",
    name: "Door lock (interlock)",
    purpose: "A safety interlock that locks the door during a programme and tells the control board the door is closed.",
    operation: "The control board will not fill or spin until the interlock reports the door locked. It releases once the water has drained and the drum has stopped.",
    interactsWith: ["control_board", "door_seal"],
    symptoms: ["Programme will not start", "Door will not unlock at the end of a cycle", "Door-related error shown on the display"],
    failureReasons: ["Worn or broken door catch", "Failed interlock switch", "Door hinge misalignment"],
    safety: "Never bypass or force a door interlock. It prevents access to a spinning drum and hot water.",
    provenance: "typical-for-type",
    sources: [TYPICAL],
  },
  {
    id: "counterweight",
    name: "Counterweights",
    purpose: "Heavy concrete blocks bolted to the outer tub that dampen its movement.",
    operation: "Their mass reduces how far an unbalanced load can throw the tub around during spin.",
    interactsWith: ["drum", "suspension"],
    symptoms: ["Loud banging during spin", "Rattle that changes with drum speed"],
    failureReasons: ["Loose fixing bolts", "Cracked counterweight block"],
    provenance: "typical-for-type",
    sources: [TYPICAL],
  },
  {
    id: "suspension",
    name: "Suspension (dampers and springs)",
    purpose: "Springs suspend the tub from the top of the cabinet and friction dampers (shock absorbers) control its movement from below.",
    operation: "Together they absorb the energy of the spinning drum so the cabinet stays still on the floor.",
    interactsWith: ["drum", "counterweight"],
    symptoms: ["Excessive vibration or the machine 'walking' during spin", "Tub knocks against the cabinet", "Tub sits lower on one side"],
    failureReasons: ["Worn damper friction pads", "Stretched or detached spring", "Broken damper mounting"],
    provenance: "typical-for-type",
    sources: [TYPICAL],
  },
  {
    id: "bearings",
    name: "Drum bearings and seal",
    purpose: "Bearings at the back of the tub let the drum shaft turn smoothly; a shaft seal keeps water away from them.",
    operation: "They carry the full weight of the drum and load at every speed, especially during high-speed spin.",
    interactsWith: ["drum", "drive_belt"],
    symptoms: ["Loud rumbling or roaring that rises with spin speed", "Drum has play when lifted by hand", "Rust-coloured streaks at the back of the tub"],
    failureReasons: ["Shaft seal leak letting water wash out the grease", "Age and high mileage", "Repeated overloading"],
    provenance: "typical-for-type",
    sources: [TYPICAL],
  },
  {
    id: "motor",
    name: "Drive motor",
    purpose: "The electric motor that turns the drum for washing and spinning.",
    operation: "The control board varies the motor's speed and direction for each programme stage.",
    interactsWith: ["drive_belt", "control_board"],
    symptoms: ["Drum does not turn although the machine fills and drains", "Burning smell", "Humming without the drum moving"],
    failureReasons: ["Worn carbon brushes (on brushed motors)", "Failed motor winding or speed sensor", "Faulty motor control circuit on the board"],
    safety: "The motor is mains-powered. Testing it needs the machine unplugged and a qualified technician.",
    provenance: "typical-for-type",
    sources: [TYPICAL],
  },
  {
    id: "drive_belt",
    name: "Drive belt",
    purpose: "A ribbed belt that transfers the motor's rotation to the drum pulley.",
    operation: "Its grip on both pulleys lets the motor turn the much larger drum at both wash and spin speeds.",
    interactsWith: ["motor", "drum", "bearings"],
    symptoms: ["Motor runs but the drum does not turn", "Drum turns freely by hand with no resistance", "Squealing during spin"],
    failureReasons: ["Belt stretched or worn", "Belt slipped off the pulley, often after a heavy unbalanced load"],
    provenance: "typical-for-type",
    sources: [TYPICAL],
  },
  {
    id: "heater",
    name: "Heating element and temperature sensor",
    purpose: "Heats the wash water in the bottom of the tub; a sensor reports the temperature to the control board.",
    operation: "The board switches the heater on until the programme temperature is reached.",
    interactsWith: ["control_board", "level_sensor", "drum"],
    symptoms: ["Laundry comes out cold", "Programme much longer than usual", "Residual current device (RCD) trips when the machine heats"],
    failureReasons: ["Element burnt out or covered in limescale", "Failed temperature sensor"],
    safety: "A tripping RCD is an electrical safety warning. Stop using the machine and call a technician.",
    provenance: "typical-for-type",
    sources: [TYPICAL],
  },
  {
    id: "level_sensor",
    name: "Water level (pressure) sensor",
    purpose: "Measures the air pressure in a tube connected to the tub to work out how much water is inside.",
    operation: "The control board uses its reading to decide when to stop filling, when the tub has drained, and whether it is safe to heat or spin.",
    interactsWith: ["control_board", "inlet_valve", "drain_pump", "heater"],
    symptoms: ["Machine overfills or does not fill", "Will not spin because it believes water remains", "Programme stops with a water-related error"],
    failureReasons: ["Blocked or split pressure tube", "Failed sensor"],
    provenance: "typical-for-type",
    sources: [TYPICAL],
  },
  {
    id: "inlet_valve",
    name: "Water inlet valve",
    purpose: "An electrically operated valve where the fill hose connects; it lets mains water into the machine.",
    operation: "The control board opens it to fill through the detergent drawer and closes it when the level sensor reports the right level.",
    interactsWith: ["control_board", "level_sensor"],
    symptoms: ["Machine does not fill or fills slowly", "Water keeps trickling in when the machine is off"],
    failureReasons: ["Blocked inlet filter screen", "Failed valve coil", "Low mains water pressure or a closed tap"],
    provenance: "typical-for-type",
    sources: [TYPICAL],
  },
  {
    id: "control_board",
    name: "Electronic control module",
    purpose: "The main circuit board that runs programmes and reads the sensors.",
    operation: "It sequences fill, wash, heat, drain and spin, and shows error information on the display when a check fails.",
    interactsWith: ["motor", "drain_pump", "inlet_valve", "heater", "level_sensor", "door_lock"],
    symptoms: ["Display dead or erratic", "Programmes stop at random points", "Several unrelated functions failing at once"],
    failureReasons: ["Component failure on the board", "Water damage", "Power surge"],
    safety: "Control boards carry mains voltage. Leave diagnosis to a qualified technician.",
    provenance: "typical-for-type",
    sources: [TYPICAL],
  },
  {
    id: "drain_pump",
    name: "Drain pump and filter",
    purpose: "An electric pump at the bottom of the machine that pumps used water out; a removable filter in front of it catches debris.",
    operation: "The control board runs it at the end of each wash and rinse and before spinning.",
    interactsWith: ["drain_hose", "level_sensor", "control_board"],
    symptoms: ["Water left in the drum at the end of a cycle", "Humming but no water moving", "Machine will not spin"],
    failureReasons: ["Pump filter blocked with lint, coins or hair grips", "Object jammed in the impeller", "Failed pump motor"],
    safety: "Unplug the machine before opening the pump filter. Water in the tub may be hot, so let it cool and have towels and a shallow tray ready.",
    provenance: "typical-for-type",
    sources: [TYPICAL, { label: "Follow the drain pump cleaning instructions in your user manual (downloadable from the Bosch product page)", url: BOSCH_PAGE.url }],
  },
  {
    id: "drain_hose",
    name: "Drain hose",
    purpose: "The flexible hose that carries pumped water to the standpipe or sink trap.",
    operation: "Its height and routing affect how easily the pump can empty the tub and prevent water siphoning back.",
    interactsWith: ["drain_pump"],
    symptoms: ["Slow draining", "Water left in the drum", "Leaks behind the machine"],
    failureReasons: ["Kinked or crushed hose behind the machine", "Blockage in the hose or household drain", "Hose installed too low or pushed too far into the standpipe"],
    provenance: "typical-for-type",
    sources: [TYPICAL],
  },
];

export const CATALOG: CatalogModel[] = [
  {
    id: "bosch-wan28281gb",
    brand: "Bosch",
    model: "WAN28281GB",
    family: "Serie 4 front-loading washing machine",
    category: "washing_machine",
    aliases: ["WAN28281GB", "WAN28281"],
    specs: [
      { label: "Type", value: "Freestanding front-loading washing machine", source: BOSCH_SPEC },
      { label: "Load capacity", value: "1–8 kg", source: BOSCH_SPEC },
      { label: "Maximum spin speed", value: "1400 rpm", source: BOSCH_PAGE },
      { label: "Energy efficiency class", value: "C", source: BOSCH_SPEC },
      { label: "Dimensions (H × W × D)", value: "84.8 × 59.8 × 55.0 cm", source: BOSCH_SPEC },
      { label: "AquaStop", value: "No", source: BOSCH_SPEC },
    ],
    references: [BOSCH_PAGE, BOSCH_SPEC],
    architectureNote:
      "This diagram shows the standard components of a front-loading washing machine arranged schematically. Positions are illustrative, not an exact teardown of this model. Check part numbers and layout against your user manual or a qualified technician before ordering anything.",
    components: FRONT_LOADER_COMPONENTS,
  },
];

export function normaliseModel(s: string): string {
  return s.toUpperCase().replace(/[^A-Z0-9]/g, "");
}

export function findCatalogModel(brand: string, model: string): CatalogModel | null {
  const b = brand.trim().toLowerCase();
  const m = normaliseModel(model);
  if (!b || !m) return null;
  return (
    CATALOG.find(
      (c) => c.brand.toLowerCase() === b && c.aliases.some((a) => normaliseModel(a) === m),
    ) ?? null
  );
}

export function getCatalogModel(id: string | null | undefined): CatalogModel | null {
  if (!id) return null;
  return CATALOG.find((c) => c.id === id) ?? null;
}
