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

const house = [
  ["140010.html", watch + "/ContestResultsByCounty/140010",
    "2026-12-17T19:03:52.421Z", "1c8b4622579647a4350d74c5d5428500fe6919490ee20f8397ee7e654820a207"],
  ["140020.html", watch + "/ContestResultsByCounty/140020",
    "2026-12-17T19:03:52.551Z", "17a3d4a53de2284f35774860ebf394b563b6dc8e5ffb9f8255011bc9af61c7a1"],
  ["140030.html", watch + "/ContestResultsByCounty/140030",
    "2026-12-17T19:03:52.658Z", "256e1bcc1c1e7c51b5e91c5c1d6755244707a9d71053d52797e20ae92f6c548c"],
  ["140040.html", watch + "/ContestResultsByCounty/140040",
    "2026-12-17T19:03:52.743Z", "34eeca68dc8ae80bed5909dc6bef58dfc3c48ae47e6e4a0de98de26de8e9c6e8"],
  ["140050.html", watch + "/ContestResultsByCounty/140050",
    "2026-12-17T19:03:52.821Z", "d1a07e0b903299a509deea426328d1a902de1332b239273aa55e9553ce6eb30b"],
  ["140060.html", watch + "/ContestResultsByCounty/140060",
    "2026-12-17T19:03:52.933Z", "0866c15191802e57604413b9c7a8c001ee14734ec1d1743992d06498cd861215"],
  ["140070.html", watch + "/ContestResultsByCounty/140070",
    "2026-12-17T19:03:53.033Z", "f9dffe1c7b734bb702bcc6d49f9049965c33b29d1afaec261fbc0dfd0ac25513"],
  ["140080.html", watch + "/ContestResultsByCounty/140080",
    "2026-12-17T19:03:53.120Z", "977e6c388cb897eaac78694dfd4d7c1b44545461528346ffb8193a0ec2060799"],
  ["140090.html", watch + "/ContestResultsByCounty/140090",
    "2026-12-17T19:03:53.209Z", "67b2e00d6e1436d8f68bafbb375b36f00ef7262530835752ab91ce0222dcbba3"],
  ["140110.html", watch + "/ContestResultsByCounty/140110",
    "2026-12-17T19:03:53.310Z", "013ae9b38e16d60b9b513d282162cbe91be83c8a9723bf3a678be3df90be2536"],
  ["140120.html", watch + "/ContestResultsByCounty/140120",
    "2026-12-17T19:03:53.387Z", "6443d479e6c7ca0d8be00c27e9224db21d58590bf067a26dec3415e46f05269e"],
  ["140130.html", watch + "/ContestResultsByCounty/140130",
    "2026-12-17T19:03:53.472Z", "b183a9aac1253411400506226468566781175788753dda25a1ee516a17a53947"],
  ["140140.html", watch + "/ContestResultsByCounty/140140",
    "2026-12-17T19:03:53.550Z", "da97f6694e7887ce351e1bd71e0d9962bc232f00cad4eeb64235c1eced9fa027"],
  ["140150.html", watch + "/ContestResultsByCounty/140150",
    "2026-12-17T19:03:53.632Z", "9922ff0d661ec732f1586c2a03211b911ebd27b2dd89abcc39707c159e5bd2a0"],
  ["140160.html", watch + "/ContestResultsByCounty/140160",
    "2026-12-17T19:03:53.710Z", "9b76377b60900fd8c6d747da7a8979737528bbde71677de9f625268211e12ae6"],
  ["140170.html", watch + "/ContestResultsByCounty/140170",
    "2026-12-17T19:03:53.789Z", "b2c14cb0d3b8f97dc49dc0356ab25e3331abd5d4de96c9ce2573de45b5a3b707"],
  ["140180.html", watch + "/ContestResultsByCounty/140180",
    "2026-12-17T19:03:53.883Z", "13e84158f860132ee38fc1550a7b5ff6dcab33863a2c582d28882e976143213b"],
  ["140190.html", watch + "/ContestResultsByCounty/140190",
    "2026-12-17T19:03:53.956Z", "25c37b6eb812e0c7932e91ec82ec96e8747df88241eb9d3e26d37f37a8633863"],
  ["140200.html", watch + "/ContestResultsByCounty/140200",
    "2026-12-17T19:03:54.035Z", "33f45bf166fffb1aea4703fdf3912528b0d2ab64f23f06945b00486ed6aef76b"],
  ["140210.html", watch + "/ContestResultsByCounty/140210",
    "2026-12-17T19:03:54.139Z", "87239798612065b0d27189d34438aa663dab6e7da9ee2f3d5d82475e9376d95d"],
  ["140220.html", watch + "/ContestResultsByCounty/140220",
    "2026-12-17T19:03:54.218Z", "0ff32a14c9264f244132278e5ec834c31202ea329467704e5f6796903941d396"],
  ["140230.html", watch + "/ContestResultsByCounty/140230",
    "2026-12-17T19:03:54.298Z", "4c2d5df3aaacc7b35c06255b9a7dedfd82a9bb3cfdadfd329370509b07f9078f"],
  ["140240.html", watch + "/ContestResultsByCounty/140240",
    "2026-12-17T19:03:54.377Z", "e91630e68e9ef37a97f46318409cd4347e52fc155340d1100bcafe9a3533a975"],
  ["140250.html", watch + "/ContestResultsByCounty/140250",
    "2026-12-17T19:03:54.462Z", "afa77e1945b250c064f00d73558db088ecd94b61b74cb0dc394d13c46751c037"],
  ["140260.html", watch + "/ContestResultsByCounty/140260",
    "2026-12-17T19:03:54.547Z", "14d97c56188642bae358af66013f5664794702ce88b7c59b211208c27eddd469"],
  ["140270.html", watch + "/ContestResultsByCounty/140270",
    "2026-12-17T19:03:54.629Z", "4038af2e4045f74802d1033ded5915b89dc1e5009890d24eadc55b23c3d209dd"],
  ["140280.html", watch + "/ContestResultsByCounty/140280",
    "2026-12-17T19:03:54.712Z", "fce3c907dc42cf8d146f0b7f3ff2b2fd44604595d35c828f31c21e30ccd2ef96"],
  ["candidates.html", "https://dos.elections.myflorida.com/candidates/CanList.asp?OfficeCode=USR&elecid=20261103-GEN",
    "2026-12-17T19:03:52.211Z", "e3b3c2f76dbf07eb35693ab7ab8e02e7fdf4336c8a9622b9128906fa15aeef7e"],
];

const registrationChecks = [
  ["miami-october.pdf", "https://www.miamidade.gov/elections/stats/2026/2026-10-voter-registration-statistics-districts.pdf",
    "2026-12-17T19:07:41.908Z", "5e61702e878ec90ca522f11221fccde2bda5a4bb1aec90879b3c51c8f2295642"],
  ["primary1.xlsx", files + "/711260/1-party-by-county.xlsx",
    "2026-12-17T19:05:02.820Z", "7aa1bacabf9a9b3daa81cab03f961b8824959c654153326ea144efefe0a799e6"],
  ["primary5.xlsx", files + "/711268/5-party-by-congressional-district.xlsx",
    "2026-12-17T19:05:02.871Z", "bb12bca042674e44658e7a1629698e94079e35efc83eeca0c7711a6eff4a8124"],
  ["primary6.xlsx", files + "/711270/6-party-by-state-senate-district.xlsx",
    "2026-12-17T19:05:02.932Z", "86c3983f68dbf585b38b67d8eefc18445a6444973955ff1fe76fae66cef22d49"],
  ["primary7.xlsx", files + "/711272/7-party-by-state-house-district.xlsx",
    "2026-12-17T19:05:02.977Z", "3ee029d1df37b5e7bc3fc8265deb4c9c071370743ba797a0c12cab9b1d5fc937"],
];

export const digest = bytes => createHash("sha256").update(bytes).digest("hex");

export async function loadEdition(directory, previous, scope = "statewide") {
  assert(["house", "registration", "statewide"].includes(scope));
  const base = scope === "house" ? edition.filter(([name]) =>
    name.endsWith(".xlsx") || ["votes.txt", "federal.html", "reporting.html"].includes(name)) : edition;
  const observations = scope === "registration" ? [
    ...edition.filter(([name]) => /^reg[1567]\.xlsx$/.test(name)), ...registrationChecks,
  ] : [
    ...base,
    ...(scope === "house" ? house : []),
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
    const authority = file === "miami-october.pdf"
      ? "Miami-Dade County Supervisor of Elections" : "Florida Department of State, Division of Elections";
    sources.push({ file, url, authority, retrievedAt, sha256, bytes: bytes.length });
  }
  if (scope !== "registration") assert(data.previous.equals(data["votes.txt"]), "state export changed since December 1");
  return { data, sources };
}
