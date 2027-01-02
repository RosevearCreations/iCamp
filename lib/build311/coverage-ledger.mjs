// Read-only staff coverage checks against the date of each fictional shift.
const fixtures = "icamp_private.camp_rosevear_operations293";
const validDate = (s) =>
  typeof s === "string" &&
  /^\d{4}-\d{2}-\d{2}$/.test(s) &&
  !Number.isNaN(Date.parse(s)) &&
  new Date(s + "T00:00:00Z").toISOString().slice(0, 10) === s;
const validTime = (s) =>
  typeof s === "string" && /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(s);
export async function coverageSummary311(client) {
  const rows = (
    await client.query(`select section,fixture_id id,payload from ${fixtures}
 where section in ('employees','crews','qualifications','training_records','shifts') and payload @> '{"fictional":true}' order by section,fixture_id`)
  ).rows;
  const by = (section) => rows.filter((r) => r.section === section);
  const staff = new Map(by("employees").map((r) => [r.id, r.payload]));
  const crews = new Map(by("crews").map((r) => [r.id, r.payload]));
  const qualifications = by("qualifications").map((r) => ({
    id: r.id,
    ...r.payload,
  }));
  const shifts = by("shifts").map(({ id, payload: s }) => {
    const employee = staff.get(s.employee_id),
      crew = crews.get(s.crew_id),
      q = qualifications.filter((q) => q.employee_id === s.employee_id);
    const reasons = [];
    if (employee?.status !== "active_demo")
      reasons.push("Employee unavailable");
    if (crew?.status !== "active_demo") reasons.push("Crew unavailable");
    if (employee && employee.crew_id !== s.crew_id)
      reasons.push("Crew mismatch");
    if (s.status !== "planned_demo") reasons.push("Not a planned demo shift");
    const dates =
      validDate(s.date) &&
      validTime(s.start_local) &&
      validTime(s.end_local) &&
      s.start_local < s.end_local;
    if (!dates) reasons.push("Invalid or overnight schedule requires review");
    if (q.length !== 1) reasons.push("Missing or ambiguous qualification");
    else {
      if (q[0].status !== "simulated_approved")
        reasons.push("Qualification requires review");
      if (
        !validDate(q[0].expires_on) ||
        !validDate(s.date) ||
        q[0].expires_on < s.date
      )
        reasons.push("Qualification expired or invalid on shift date");
    }
    return {
      id,
      employee: s.employee_id,
      role: employee?.role ?? "Unknown",
      crew: s.crew_id,
      crew_name: crew?.name ?? "Unknown",
      date: s.date,
      start: s.start_local,
      end: s.end_local,
      qualification: q.length === 1 ? q[0].qualification : "Review",
      expires: q.length === 1 ? q[0].expires_on : null,
      reasons,
      valid_schedule: dates,
    };
  });
  for (const s of shifts)
    if (
      s.valid_schedule &&
      shifts.some(
        (o) =>
          o.id !== s.id &&
          o.valid_schedule &&
          o.employee === s.employee &&
          o.date === s.date &&
          s.start < o.end &&
          o.start < s.end,
      )
    )
      s.reasons.push("Overlapping planned shifts");
  const groups = new Map();
  for (const s of shifts) {
    const key = s.date + "|" + s.crew;
    const g = groups.get(key) ?? {
      date: s.date,
      crew: s.crew,
      crew_name: s.crew_name,
      planned: 0,
      eligible: 0,
      blocked: 0,
    };
    g.planned++;
    if (s.reasons.length === 0) g.eligible++;
    else g.blocked++;
    groups.set(key, g);
  }
  const training = by("training_records").reduce((acc, r) => {
    const k = r.payload.status ?? "unknown";
    acc[k] = (acc[k] ?? 0) + 1;
    return acc;
  }, {});
  return {
    shifts,
    groups: [...groups.values()].sort((a, b) =>
      (a.date + "|" + a.crew).localeCompare(b.date + "|" + b.crew),
    ),
    training,
    staff_count: staff.size,
  };
}
