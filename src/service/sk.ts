import { JWT } from "@/model/jwt";
import { SK, SKActivityHonorRate, SKHonorRate, SKPosition, SKStaff } from "@/model/sk";
import { Result } from "@/model/result";
import ActivitySchema from "@/schema/activity";
import ContractSchema from "@/schema/contract";
import MainActivitySchema from "@/schema/mainActivity";
import SKSchema from "@/schema/sk";
import { isValidObjectId } from "mongoose";
import { Team } from "@/model/user";

const teamList = (teams: Team[] | Team | null | undefined): Team[] =>
  Array.isArray(teams) ? teams : teams ? [teams] : [];
const canAccess = (teams: Team[] | Team | null | undefined, claims: JWT) =>
  Boolean(claims.team) && (claims.team === "TU" || teamList(teams).includes(claims.team as Team));
const validPositions = ["ENUMERATION", "SUPERVISION", "PROCESSING"] as const;

const loadMainActivity = async (id: string, claims: JWT) => {
  if (!isValidObjectId(id)) return { error: "ID Kegiatan Utama tidak valid", code: 400 as const };
  const mainActivity = await MainActivitySchema.findById(id);
  if (!mainActivity || !canAccess(mainActivity.team, claims)) {
    return { error: "Kegiatan Utama tidak ditemukan", code: 404 as const };
  }
  return { mainActivity };
};

const normalizeStaff = (rawStaff: unknown): SKStaff[] | null => {
  if (!Array.isArray(rawStaff)) return null;
  const normalized: SKStaff[] = [];
  for (const raw of rawStaff) {
    if (!raw || typeof raw !== "object") return null;
    const staff = raw as Record<string, unknown>;
    const source = staff.source === "PARTNER" ? "PARTNER" : staff.source === "MANUAL" ? "MANUAL" : null;
    const name = typeof staff.name === "string" ? staff.name.trim() : "";
    const title = typeof staff.title === "string" ? staff.title.trim() : "";
    if (!source || !name || !title || !Array.isArray(staff.honorRates)) return null;
    if (source === "MANUAL" && staff.honorRates.length !== 1) return null;
    const honorRates: SKHonorRate[] = [];
    for (const rawRate of staff.honorRates) {
      if (!rawRate || typeof rawRate !== "object") return null;
      const rate = rawRate as Record<string, unknown>;
      const ratePosition = typeof rate.position === "string" ? rate.position : "";
      const unit = typeof rate.unit === "string" ? rate.unit.trim() : "";
      if (!validPositions.includes(ratePosition as typeof validPositions[number])) return null;
      if (!unit) return null;
      const hasHonorRate = rate.honorRate !== null && rate.honorRate !== undefined && rate.honorRate !== "";
      const rateValue = Number(rate.honorRate);
      if (hasHonorRate && (!Number.isFinite(rateValue) || rateValue < 0)) return null;

      if (source === "PARTNER") {
        if (
          !rate.activityId ||
          typeof rate.activityName !== "string" ||
          typeof rate.activityCode !== "string" ||
          !hasHonorRate
        ) return null;
        honorRates.push({
          activityId: String(rate.activityId),
          activityName: rate.activityName,
          activityCode: rate.activityCode,
          unit,
          position: ratePosition as SKPosition,
          honorRate: rateValue,
        });
      } else {
        if (rate.activityId || rate.activityName || rate.activityCode) return null;
        honorRates.push({
          position: ratePosition as SKPosition,
          unit,
          ...(hasHonorRate ? { honorRate: rateValue } : {}),
        });
      }
    }
    if (source === "PARTNER" && (!staff.partnerNik || !honorRates.length)) return null;
    normalized.push({
      source,
      ...(source === "PARTNER" ? { partnerNik: String(staff.partnerNik) } : {}),
      name,
      title,
      honorRates,
    });
  }
  return normalized;
};

export const getSKs = async (claims: JWT): Promise<Result<any[]>> => {
  if (!claims.team) return { data: [], message: "User tidak memiliki tim", code: 200 };
  const query = claims.team === "TU" ? {} : { team: claims.team };
  const documents = await SKSchema.find(query).sort({ date: -1, createdAt: -1 });
  return { data: documents, message: "Daftar SK berhasil diambil", code: 200 };
};

export const getSK = async (id: string, claims: JWT): Promise<Result<any>> => {
  if (!isValidObjectId(id)) return { data: null, message: "ID SK tidak valid", code: 400 };
  const document = await SKSchema.findById(id);
  if (!document || !canAccess(document.team, claims)) return { data: null, message: "SK tidak ditemukan", code: 404 };
  return { data: document, message: "SK berhasil diambil", code: 200 };
};

export const syncSKStaff = async (mainActivityId: string, claims: JWT): Promise<Result<SKStaff[]>> => {
  const loaded = await loadMainActivity(mainActivityId, claims);
  if ("error" in loaded) return { data: null, message: loaded.error ?? "Kegiatan Utama tidak ditemukan", code: loaded.code ?? 404 };
  const mainActivity = loaded.mainActivity;
  const activities = await ActivitySchema.find({ mainActivityId: mainActivity._id }).select("_id name code unit category year updatedAt").lean();
  const activityById = new Map(activities.map((activity) => [String(activity._id), activity]));
  const ids = [...activityById.keys()];
  if (!ids.length) return { data: [], message: "Belum ada kegiatan pada Kegiatan Utama ini", code: 200 };

  const contracts = await ContractSchema.find({ "activities._id": { $in: ids } })
    .select("partner activities")
    .lean();
  const staffByNik = new Map<string, SKStaff>();
  const rateByPartnerAndActivity = new Map<string, {
    staff: SKStaff;
    rate: SKActivityHonorRate;
  }>();
  for (const contract of contracts) {
    for (const line of contract.activities ?? []) {
      const activityId = String((line as any)._id ?? "");
      const activity = activityById.get(activityId);
      if (!activity) continue;
      const partnerNik = String((contract.partner as any)?.nik ?? "").trim();
      if (!partnerNik) continue;
      const position = activity.category === "ENUMERATION" ? "ENUMERATION"
        : activity.category === "SUPERVISION" ? "SUPERVISION"
          : activity.category === "PROCESSING" ? "PROCESSING" : null;
      if (!position) continue;
      const name = String((contract.partner as any)?.name ?? "").trim();
      const rateValue = Number(line.rate);
      const unit = String((line as any).unit ?? activity.unit ?? "").trim();
      if (!name || !unit || !Number.isFinite(rateValue) || rateValue < 0) continue;

      let staff = staffByNik.get(partnerNik);
      if (!staff) {
        staff = {
          source: "PARTNER",
          partnerNik,
          name,
          title: "Mitra Statistik",
          honorRates: [],
        };
        staffByNik.set(partnerNik, staff);
      }

      const key = JSON.stringify([partnerNik, activityId]);
      const existing = rateByPartnerAndActivity.get(key);
      if (!existing || rateValue > existing.rate.honorRate) {
        const rate: SKActivityHonorRate = {
          activityId,
          activityName: activity.name,
          activityCode: activity.code,
          unit,
          position: position as SKPosition,
          honorRate: rateValue,
        };
        rateByPartnerAndActivity.set(key, { staff, rate });
      }
    }
  }
  for (const { staff, rate } of rateByPartnerAndActivity.values()) {
    staff.honorRates.push(rate);
  }
  const data = [...staffByNik.values()]
    .map((staff) => ({
      ...staff,
      honorRates: staff.honorRates.sort((a, b) =>
        ("activityName" in a ? a.activityName : "").localeCompare("activityName" in b ? b.activityName : ""),
      ),
    }))
    .sort((a, b) => a.name.localeCompare(b.name));
  return { data, message: "Data petugas SPK berhasil disinkronkan", code: 200 };
};

export const createSK = async (payload: Partial<SK>, claims: JWT): Promise<Result<any>> => {
  if (!claims.team) return { data: null, message: "User tidak memiliki tim", code: 403 };
  const mainActivityId = String(payload.mainActivityId ?? "");
  const loaded = await loadMainActivity(mainActivityId, claims);
  if ("error" in loaded) return { data: null, message: loaded.error ?? "Kegiatan Utama tidak ditemukan", code: loaded.code ?? 404 };
  const number = typeof payload.number === "string" ? payload.number.trim() : "";
  const date = payload.date ? new Date(payload.date) : null;
  const staff = normalizeStaff(payload.staff);
  if (!number || !date || Number.isNaN(date.getTime()) || !staff) {
    return { data: null, message: "Nomor, tanggal, dan data petugas wajib valid", code: 400 };
  }
  try {
    const data = await SKSchema.create({
      number,
      date,
      mainActivityId: String(loaded.mainActivity._id),
      mainActivityName: loaded.mainActivity.name,
      year: loaded.mainActivity.year,
      team: teamList(loaded.mainActivity.team),
      staff,
      createdBy: claims.sub,
    });
    return { data, message: "SK berhasil dibuat", code: 201 };
  } catch (error: any) {
    if (error?.code === 11000) return { data: null, message: "Nomor SK sudah digunakan", code: 409 };
    throw error;
  }
};

export const updateSK = async (id: string, payload: Partial<SK>, claims: JWT): Promise<Result<any>> => {
  if (!isValidObjectId(id)) return { data: null, message: "ID SK tidak valid", code: 400 };
  const existing = await SKSchema.findById(id);
  if (!existing || !canAccess(existing.team, claims)) return { data: null, message: "SK tidak ditemukan", code: 404 };
  const mainActivityId = String(payload.mainActivityId ?? existing.mainActivityId);
  const loaded = await loadMainActivity(mainActivityId, claims);
  if ("error" in loaded) return { data: null, message: loaded.error ?? "Kegiatan Utama tidak ditemukan", code: loaded.code ?? 404 };
  const number = typeof payload.number === "string" ? payload.number.trim() : existing.number;
  const date = payload.date === undefined ? existing.date : new Date(payload.date);
  const staff = payload.staff === undefined ? existing.staff as unknown as SKStaff[] : normalizeStaff(payload.staff);
  if (!number || !date || Number.isNaN(new Date(date).getTime()) || !staff) {
    return { data: null, message: "Nomor, tanggal, dan data petugas wajib valid", code: 400 };
  }
  try {
    existing.number = number;
    existing.date = date;
    existing.mainActivityId = String(loaded.mainActivity._id);
    existing.mainActivityName = loaded.mainActivity.name;
    existing.year = loaded.mainActivity.year;
    existing.team = teamList(loaded.mainActivity.team);
    existing.staff = staff as any;
    await existing.save();
    return { data: existing, message: "SK berhasil diperbarui", code: 200 };
  } catch (error: any) {
    if (error?.code === 11000) return { data: null, message: "Nomor SK sudah digunakan", code: 409 };
    throw error;
  }
};

export const deleteSK = async (id: string, claims: JWT): Promise<Result<null>> => {
  if (!isValidObjectId(id)) return { data: null, message: "ID SK tidak valid", code: 400 };
  const existing = await SKSchema.findById(id);
  if (!existing || !canAccess(existing.team, claims)) return { data: null, message: "SK tidak ditemukan", code: 404 };
  await existing.deleteOne();
  return { data: null, message: "SK berhasil dihapus", code: 200 };
};
