// Fixed by the client: stock goes out to one of these, and each part belongs to one. Same list as the server's.
export const DEPARTMENTS = ["Loom", "Plant", "Finishing", "Quality", "Electric", "Printing"] as const;

export type Department = (typeof DEPARTMENTS)[number];
