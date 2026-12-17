import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import path from "node:path";

const watch = "https://floridaelectionwatch.gov";
const files = "https://files.floridados.gov/media";
const edition = [
  ["120000.html", watch + "/ContestResultsByCounty/120000",
    "2026-12-17T17:09:36.978Z", "21e7e12c0d1d1abe2d6a8306b343b523fc8f53d53a585760a01042ab6a81879b"],
  ["160000.html", watch + "/ContestResultsByCounty/160000",
    "2026-12-17T17:09:37.077Z", "ae7093ec9d26581ecb36e728c9839779e9b6b9e8b0c8fa47eb7edd8ff66440fb"],
  ["160200.html", watch + "/ContestResultsByCounty/160200",
    "2026-12-17T17:09:37.182Z", "37e13eb9a5a14cad18194683df69e3e257f7c8a5e62161d6852a944a25fc3cf6"],
  ["160500.html", watch + "/ContestResultsByCounty/160500",
    "2026-12-17T17:09:37.281Z", "a7359a421c3b234e832f04989689ccc90cfbc84d8c86edc9f5c74e26f8e1e747"],
  ["160800.html", watch + "/ContestResultsByCounty/160800",
    "2026-12-17T17:09:37.376Z", "dcd5b828dd3a23e306c9187cfc93d558271e47eb4e97cb48d2b90cba8f1fa720"],
  ["500001.html", watch + "/ContestResultsByCounty/500001",
    "2026-12-17T17:09:37.453Z", "58ecdaf8418f91bcec2165995093981644078e07b4791bce1aee06ac43988d85"],
  ["900001.html", watch + "/ContestResultsByCounty/900001",
    "2026-12-17T17:09:37.558Z", "abba6d0c7d833fbb941ea37f8258f0c62242917480830fc3c5f21cb96f09a8c9"],
  ["900002.html", watch + "/ContestResultsByCounty/900002",
    "2026-12-17T17:09:37.622Z", "c76eafe3cafcf889f7ebae427f53ca147c74e00cb6e9a71860da8cd45d0cc047"],
  ["900003.html", watch + "/ContestResultsByCounty/900003",
    "2026-12-17T17:09:37.717Z", "40edd62a4e5ac533c605654573aebcdf603fb01de123bd874e260ee2a00f53c2"],
  ["amendments.html", watch + "/Amendments",
    "2026-12-17T17:09:35.690Z", "a4a6966dd12ee7f95bf47e63aaed285882621d45f1b8ed0a2edb853aeebdc66c"],
  ["federal.html", watch + "/FederalOffices/",
    "2026-12-17T17:08:46.570Z", "c39525720004991627d0d91b74534f8e3a8f6491907f833c2fbaf3ae14a45ecd"],
  ["judicial.html", watch + "/JudicialOffices/SupremeCourt",
    "2026-12-17T17:09:35.586Z", "1bfec5697d788b130b2bac0d3eee37c36326600f5320d7d3a91498f4406104b7"],
  ["reg1.xlsx", files + "/711453/1-party-by-county.xlsx",
    "2026-12-17T17:12:11.168Z", "4784f9f82e2074dbfde75403fcef1424302674add5195b7964176ad8961aac52"],
  ["reg2.xlsx", files + "/711455/2-race-by-county.xlsx",
    "2026-12-17T17:12:11.321Z", "ca4cbcba2271f28651c1361b749c94074a2df8adc30e5d9d0045ece812e09585"],
  ["reg3.xlsx", files + "/711457/3-party-by-county-by-race.xlsx",
    "2026-12-17T17:12:11.539Z", "336fc66c2bcf282d091531a53b12ac65f329d8bef8ece7c872e38801b325503d"],
  ["reg4.xlsx", files + "/711459/4-party-by-precinct-supplemental-with-minor-party.xlsx",
    "2026-12-17T17:12:11.815Z", "5f4b280c01a05a1f94c3fb55e01b17b3570ab6aa529da0e332547d434ca40f82"],
  ["reg5.xlsx", files + "/711461/5-party-by-congressional-district.xlsx",
    "2026-12-17T17:12:11.882Z", "a2121cdd6e391e521e2a84fe0987e8b8835f6d471b3e09c14a3a345a55789f4e"],
  ["reg6.xlsx", files + "/711463/6-party-by-state-senate-district.xlsx",
    "2026-12-17T17:12:12.064Z", "71206325e37844ab767f7909ca96294910c551d81061ebdbfa118830ce088fff"],
  ["reg7.xlsx", files + "/711465/7-party-by-state-house-district.xlsx",
    "2026-12-17T17:12:12.142Z", "4f9d47e3c3c10aaa6676507d7372b0bcbea62759c6e01aba2b3c02cfa39bd225"],
  ["reg8.xlsx", files + "/711467/8-by-judicial-circuit.xlsx",
    "2026-12-17T17:12:12.315Z", "17b25083adb20e31b44ff9533402858c28ecb9804bf7501e599e6b76e6ea674b"],
  ["reporting.html", watch + "/CountyReportingStatus",
    "2026-12-17T17:08:46.265Z", "35413739f9ee1b6b78fefd9c4fa9ad6246f3efa0357a69c1198033d14a58fb6d"],
  ["state.html", watch + "/StateOffices/",
    "2026-12-17T17:08:46.456Z", "df8c4bdd6ddee3dfe2fce0782b47cb159206341d296661cc5867dc6f76301362"],
  ["votes.txt", "https://flelectionfiles.floridados.gov/enightfilespublic/20261103_ElecResultsFL.txt?v=12847570",
    "2026-12-17T17:12:10.913Z", "6da5bdddd2f6dbd05e5f20b3a0f9e35dd64ef969401ed27ff3d4cc708035da90"],
];

export const digest = bytes => createHash("sha256").update(bytes).digest("hex");

export async function loadEdition(directory, previous) {
  const observations = [
    ...edition,
    ["previous", "https://flelectionfiles.floridados.gov/enightfilespublic/20261103_ElecResultsFL.txt",
      "2026-12-01T03:04:23.378026Z", "6da5bdddd2f6dbd05e5f20b3a0f9e35dd64ef969401ed27ff3d4cc708035da90"],
  ];
  const data = {};
  const sources = [];
  for (const [file, url, retrievedAt, sha256] of observations) {
    const location = file === "previous" ? previous : path.join(directory, file);
    const bytes = await readFile(location);
    assert.equal(digest(bytes), sha256, file + ": source changed; review the new edition separately");
    data[file] = bytes;
    sources.push({ file, url, retrievedAt, sha256, bytes: bytes.length });
  }
  assert(data.previous.equals(data["votes.txt"]), "state export changed since December 1");
  return { data, sources };
}
