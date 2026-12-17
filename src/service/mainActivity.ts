import { JWT } from "@/model/jwt";
import { MainActivity } from "@/model/mainActivity";
import { Result } from "@/model/result";
import ActivitySchema from "@/schema/activity";
import MainActivitySchema from "@/schema/mainActivity";
import { parse } from "csv-parse/sync";
import { isValidObjectId } from "mongoose";
import { Team } from "@/model/user";

const normalizeName = (name: string) => name.trim().replace(/\s+/g, " ").toLocaleLowerCase("id-ID");
const validTeams: Team[] = ["SOSIAL", "PRODUKSI", "DISTRIBUSI", "NERWILIS", "IPDS", "TU"];
const canManage = (claims: JWT) => Boolean(claims.team);
const teamList = (teams: Team[] | Team | null | undefined): Team[] =>
  Array.isArray(teams) ? teams : teams ? [teams] : [];
const validTeamList = (teams: unknown): teams is Team[] =>
  Array.isArray(teams) && teams.length > 0 && teams.every((team) => validTeams.includes(team));
const canAccess = (record: { team?: Team[] | Team }, claims: JWT) =>
  Boolean(claims.team) && (claims.team === "TU" || teamList(record.team).includes(claims.team as Team));
const csvCell = (value: unknown) => {
  const text = value === undefined || value === null ? "" : String(value);
  return /[;"\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
};

export const getMainActivities = async (
  claims: JWT,
  year?: string,
  activeOnly = false,
  teamFilter?: string,
): Promise<Result<any[]>> => {
  const query: Record<string, any> = {};
  if (year) query.year = Number(year);
  if (activeOnly) query.isActive = true;
  if (claims.team !== "TU") {
    if (!claims.team) return { data: [], message: "User tidak memiliki tim", code: 200 };
    if (teamFilter && teamFilter !== claims.team) return { data: [], message: "Tidak ada Kegiatan Utama untuk tim tersebut", code: 200 };
    query.team = claims.team;
  } else if (teamFilter && validTeams.includes(teamFilter as Team)) {
    query.team = teamFilter;
  }
  const records = await MainActivitySchema.find(query).sort({ year: -1, name: 1 });
  const data = await Promise.all(records.map(async (record) => ({
    ...record.toObject(),
    team: teamList(record.team),
    activityCount: await ActivitySchema.countDocuments({ mainActivityId: record._id }),
  })));
  return { data, message: "Successfully retrieved main activities", code: 200 };
};

export const downloadMainActivities = async (claims: JWT): Promise<Result<Buffer | null>> => {
  if (!canManage(claims)) {
    return { data: null, message: "User tidak memiliki tim untuk mengelola Kegiatan Utama", code: 403 };
  }
  const result = await getMainActivities(claims);
  const headers = ["_id", "name", "year", "team", "isActive"];
  const rows = result.data.map((item) => [
    item._id,
    item.name,
    item.year,
    teamList(item.team).join("|"),
    item.isActive,
  ]);
  const csv = [headers, ...rows].map((row) => row.map(csvCell).join(";")).join("\r\n");
  return { data: Buffer.from(csv, "utf-8"), message: "Master Kegiatan Utama berhasil diunduh", code: 200 };
};

export const uploadMainActivities = async (file: File | undefined, claims: JWT): Promise<Result<null>> => {
  if (!canManage(claims)) {
    return { data: null, message: "User tidak memiliki tim untuk mengelola Kegiatan Utama", code: 403 };
  }
  if (!file) return { data: null, message: "File CSV wajib dipilih", code: 400 };
  if (file.type !== "text/csv" && !file.name.toLowerCase().endsWith(".csv")) {
    return { data: null, message: "File harus berformat CSV", code: 400 };
  }

  let records: string[][];
  try {
    records = parse(await file.text(), { delimiter: ";", skip_empty_lines: true, bom: true }) as string[][];
  } catch (error) {
    const message = error instanceof Error ? error.message : "Format CSV tidak valid";
    return { data: null, message: `Format CSV tidak valid: ${message}`, code: 400 };
  }
  if (records.length < 2) return { data: null, message: "CSV harus berisi header dan minimal satu data", code: 400 };

  const headers = records[0].map((header) => header.trim());
  const requiredHeaders = ["name", "year", "team"];
  if (requiredHeaders.some((header) => !headers.includes(header))) {
    return { data: null, message: "CSV wajib memiliki kolom name, year, dan team", code: 400 };
  }

  const importRows: Array<{
    id: string;
    name: string;
    normalizedName: string;
    year: number;
    team: Team[];
    isActive: boolean;
    line: number;
  }> = [];
  const seenIds = new Set<string>();

  for (const [index, values] of records.slice(1).entries()) {
    const item: Record<string, string> = {};
    headers.forEach((header, column) => {
      item[header] = values[column]?.trim() ?? "";
    });
    const line = index + 2;
    const name = typeof item.name === "string" ? item.name.trim().replace(/\s+/g, " ") : "";
    const year = Number(item.year);
    const rawTeam = typeof item.team === "string" ? item.team.trim() : "";
    const team = rawTeam
      ? [...new Set(rawTeam.split("|").map((value) => value.trim()).filter(Boolean))]
      : claims.team === "TU" ? [] : [claims.team as Team];
    const id = typeof item._id === "string" ? item._id.trim().toLowerCase() : "";
    const rawActive = typeof item.isActive === "string" ? item.isActive.trim().toLowerCase() : "";
    const isActive = rawActive ? rawActive === "true" : true;

    if (!name || !Number.isInteger(year) || year < 2000 || year > 2100 || !validTeamList(team)) {
      return { data: null, message: `Nama, tahun, atau tim tidak valid pada baris ${line}`, code: 400 };
    }
    if (rawActive && rawActive !== "true" && rawActive !== "false") {
      return { data: null, message: `Status isActive harus true atau false pada baris ${line}`, code: 400 };
    }
    if (id && (!isValidObjectId(id) || seenIds.has(id))) {
      return { data: null, message: `ID Kegiatan Utama tidak valid atau duplikat pada baris ${line}`, code: 400 };
    }
    if (id) seenIds.add(id);
    if (claims.team !== "TU" && !team.includes(claims.team as Team)) {
      return { data: null, message: `Tim Anda harus tercantum pada baris ${line}`, code: 403 };
    }
    importRows.push({ id, name, normalizedName: normalizeName(name), year, team, isActive, line });
  }

  const existingRecords = await MainActivitySchema.find({}).lean();
  const existingById = new Map<string, (typeof existingRecords)[number]>(
    existingRecords.map((record) => [String(record._id), record] as const),
  );
  const replacements = new Map<string, (typeof importRows)[number]>();
  const newRows: typeof importRows = [];

  for (const row of importRows) {
    if (!row.id) {
      newRows.push(row);
      continue;
    }
    const existing = existingById.get(row.id);
    if (!existing || !canAccess(existing, claims)) {
      return { data: null, message: `Kegiatan Utama tidak ditemukan atau tidak dapat diakses pada baris ${row.line}`, code: 404 };
    }
    if (row.year !== existing.year && await ActivitySchema.exists({ mainActivityId: row.id })) {
      return { data: null, message: `Tahun tidak dapat diubah karena Kegiatan Utama sudah digunakan (baris ${row.line})`, code: 409 };
    }
    if (row.team.join("|") !== teamList(existing.team).join("|")) {
      const linkedTeams: string[] = await ActivitySchema.distinct("team", { mainActivityId: row.id });
      if (linkedTeams.some((team) => !row.team.includes(team as Team))) {
        return { data: null, message: `Tim Kegiatan yang terhubung harus tetap tercakup (baris ${row.line})`, code: 409 };
      }
    }
    replacements.set(row.id, row);
  }

  const finalRecords = existingRecords.map((record) => {
    const replacement = replacements.get(String(record._id));
    return replacement ? { ...replacement, id: String(record._id) } : {
      id: String(record._id),
      name: record.name,
      normalizedName: record.normalizedName,
      year: record.year,
      team: teamList(record.team),
      isActive: record.isActive,
      line: 0,
    };
  });
  finalRecords.push(...newRows.map((row) => ({ ...row, id: `new-${row.line}` })));
  const usedKeys = new Map<string, number>();
  for (const record of finalRecords) {
    for (const team of record.team) {
      const key = `${team}|${record.year}|${record.normalizedName}`;
      const previousLine = usedKeys.get(key);
      if (previousLine !== undefined) {
        const detail = record.line ? `baris ${record.line}` : `master yang sudah ada`;
        const previous = previousLine ? `baris ${previousLine}` : `master yang sudah ada`;
        return { data: null, message: `Nama Kegiatan Utama duplikat pada ${detail} dan ${previous}`, code: 409 };
      }
      usedKeys.set(key, record.line);
    }
  }

  const operations = importRows.map((row) => row.id
    ? { updateOne: { filter: { _id: row.id }, update: { $set: { name: row.name, normalizedName: row.normalizedName, year: row.year, team: row.team, isActive: row.isActive } } } }
    : { insertOne: { document: { name: row.name, normalizedName: row.normalizedName, year: row.year, team: row.team, isActive: row.isActive } } });
  try {
    await MainActivitySchema.bulkWrite(operations);
  } catch (error) {
    if (error && typeof error === "object" && "code" in error && error.code === 11000) {
      return { data: null, message: "Nama Kegiatan Utama sudah digunakan pada tim dan tahun tersebut", code: 409 };
    }
    throw error;
  }
  return { data: null, message: `${importRows.length} Kegiatan Utama berhasil diunggah`, code: 200 };
};

export const getMainActivity = async (id: string, claims: JWT): Promise<Result<any>> => {
  if (!isValidObjectId(id)) return { data: null, message: "Invalid main activity ID", code: 400 };
  const data = await MainActivitySchema.findById(id);
  if (data && !canAccess(data, claims)) return { data: null, message: "Main activity not found", code: 404 };
  return { data, message: data ? "Successfully retrieved main activity" : "Main activity not found", code: data ? 200 : 404 };
};

export const storeMainActivity = async (
  payload: MainActivity,
  claims: JWT,
): Promise<Result<any>> => {
  if (!canManage(claims)) return { data: null, message: "User tidak memiliki tim untuk mengelola Kegiatan Utama", code: 403 };
  const name = typeof payload.name === "string" ? payload.name.trim().replace(/\s+/g, " ") : "";
  const year = Number(payload.year);
  const team = payload.team ?? [claims.team as Team];
  if (!name || !Number.isInteger(year) || year < 2000 || year > 2100 || !validTeamList(team)) {
    return { data: null, message: "Nama dan tahun Kegiatan Utama wajib valid", code: 400 };
  }
  if (claims.team !== "TU" && !teamList(team).includes(claims.team as Team)) {
    return { data: null, message: "Tim Anda harus tetap dipilih pada Kegiatan Utama", code: 403 };
  }
  try {
    const data = await MainActivitySchema.create({ name, normalizedName: normalizeName(name), year, isActive: true, team: [...new Set(team)] });
    return { data, message: "Kegiatan Utama berhasil dibuat", code: 201 };
  } catch (error: any) {
    if (error?.code === 11000) return { data: null, message: "Nama Kegiatan Utama sudah digunakan pada tim dan tahun tersebut", code: 409 };
    throw error;
  }
};

export const updateMainActivity = async (
  id: string,
  payload: Partial<MainActivity>,
  claims: JWT,
): Promise<Result<any>> => {
  if (!canManage(claims)) return { data: null, message: "User tidak memiliki tim untuk mengelola Kegiatan Utama", code: 403 };
  if (!isValidObjectId(id)) return { data: null, message: "Invalid main activity ID", code: 400 };
  const existing = await MainActivitySchema.findById(id);
  if (!existing) return { data: null, message: "Main activity not found", code: 404 };
  if (!canAccess(existing, claims) || (claims.team !== "TU" && !teamList(existing.team).length)) return { data: null, message: "Main activity not found", code: 404 };
  const name = typeof payload.name === "string" ? payload.name.trim().replace(/\s+/g, " ") : existing.name;
  const year = payload.year === undefined ? existing.year : Number(payload.year);
  const isActive = payload.isActive === undefined ? existing.isActive : Boolean(payload.isActive);
  const existingTeams = teamList(existing.team);
  const team = payload.team ?? existingTeams;
  if (!name || !Number.isInteger(year) || year < 2000 || year > 2100 || !validTeamList(team)) {
    return { data: null, message: "Nama dan tahun Kegiatan Utama wajib valid", code: 400 };
  }
  if (claims.team !== "TU" && !teamList(team).includes(claims.team as Team)) {
    return { data: null, message: "Tim Anda harus tetap dipilih pada Kegiatan Utama", code: 403 };
  }
  if (year !== existing.year) {
    const referenced = await ActivitySchema.exists({ mainActivityId: id });
    if (referenced) return { data: null, message: "Tahun tidak dapat diubah karena Kegiatan Utama sudah digunakan", code: 409 };
  }
  if (payload.team !== undefined) {
    const linkedActivities = await ActivitySchema.find({ mainActivityId: id }).select("team").lean();
    if (linkedActivities.some((activity) => !teamList(team).includes(activity.team))) {
      return { data: null, message: "Semua tim Kegiatan yang terhubung harus tetap tercakup dalam Kegiatan Utama", code: 409 };
    }
  }
  try {
    const update: Record<string, unknown> = { name, normalizedName: normalizeName(name), year, isActive };
    update.team = [...new Set(team)];
    const data = await MainActivitySchema.findByIdAndUpdate(
      id,
      update,
      { new: true, runValidators: true },
    );
    return { data, message: "Kegiatan Utama berhasil diperbarui", code: 200 };
  } catch (error: any) {
    if (error?.code === 11000) return { data: null, message: "Nama Kegiatan Utama sudah digunakan pada tim dan tahun tersebut", code: 409 };
    throw error;
  }
};

export const deleteMainActivity = async (id: string, claims: JWT): Promise<Result<null>> => {
  if (!canManage(claims)) return { data: null, message: "User tidak memiliki tim untuk mengelola Kegiatan Utama", code: 403 };
  if (!isValidObjectId(id)) return { data: null, message: "Invalid main activity ID", code: 400 };
  const existing = await MainActivitySchema.findById(id);
  if (!existing || !canAccess(existing, claims) || (claims.team !== "TU" && !teamList(existing.team).length)) {
    return { data: null, message: "Main activity not found", code: 404 };
  }
  const referenced = await ActivitySchema.exists({ mainActivityId: id });
  if (referenced) return { data: null, message: "Kegiatan Utama sudah digunakan; nonaktifkan jika tidak dipakai lagi", code: 409 };
  const deleted = await MainActivitySchema.findByIdAndDelete(id);
  return { data: null, message: deleted ? "Kegiatan Utama berhasil dihapus" : "Main activity not found", code: deleted ? 200 : 404 };
};