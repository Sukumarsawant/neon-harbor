export type Objective =
  | { type: "goto"; place: string }
  | { type: "drive"; place: string }
  | { type: "talk"; npc: string }
  | { type: "pickup"; item: string; place: string }
  | { type: "deliver"; item: string; place: string }
  | { type: "evade" };

export type Mission = {
  id: string; title: string; giver: string; briefing: string; difficulty: number;
  reward: { cash: number }; time_limit_s: number; start_wanted: number; max_wanted: number;
  objectives: Objective[];
};

export type Issue = { path: string; message: string };
export type Validation = { ok: boolean; errors: Issue[]; warnings: Issue[]; estimate_s: number | null };
