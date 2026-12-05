import { google } from "googleapis";

/**
 * 서버에서만 사용하세요 (private key가 들어있어서 절대 클라이언트 코드에 import하면 안 됩니다).
 * .env에 GOOGLE_SERVICE_ACCOUNT_EMAIL, GOOGLE_PRIVATE_KEY, GOOGLE_SHEET_ID 가 있어야 합니다.
 */
function getAuth() {
  const email = process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL;
  const key = process.env.GOOGLE_PRIVATE_KEY;
  if (!email || !key) {
    throw new Error(
      "GOOGLE_SERVICE_ACCOUNT_EMAIL / GOOGLE_PRIVATE_KEY 환경변수가 없어요."
    );
  }
  return new google.auth.JWT({
    email,
    key: key.replace(/\\n/g, "\n"),
    scopes: ["https://www.googleapis.com/auth/spreadsheets"],
  });
}

/**
 * tabName: 시트 하단 탭 이름 (예: "강의평", "시험정보")
 * row: 그 탭의 헤더 순서와 똑같은 순서의 값 배열
 */
export async function appendRowToSheet(
  tabName: string,
  row: (string | number | null)[],
  knownIds?: Set<string>
) {
  const written = await appendRowsToSheet(tabName, [row], knownIds);
  return written > 0;
}

/** 한 번의 Sheets API 쓰기 요청으로 여러 행을 추가해 요청 할당량을 아낍니다. */
export async function appendRowsToSheet(
  tabName: string,
  rows: (string | number | null)[][],
  knownIds?: Set<string>
) {
  if (!rows.length) return 0;
  const sheetId = process.env.GOOGLE_SHEET_ID;
  if (!sheetId) {
    throw new Error("GOOGLE_SHEET_ID 환경변수가 없어요.");
  }

  const auth = getAuth();
  const sheets = google.sheets({ version: "v4", auth });
  const seenIds = knownIds ? new Set(knownIds) : null;
  const pending = rows.filter((row) => {
    const recordId = String(row[row.length - 2] ?? "");
    if (!seenIds || !recordId) return true;
    if (seenIds.has(recordId)) return false;
    seenIds.add(recordId); // 같은 배치 입력 안의 중복도 제거합니다.
    return true;
  });
  if (!pending.length) return 0;

  let written = 0;
  // 한 요청을 50행 이하, 약 1MB 이하로 제한합니다. 긴 족보 본문도 요청 크기 한도에
  // 가까워지지 않게 하고, 일부 청크가 성공한 뒤 실패해도 다음 실행에서 ID로 이어갑니다.
  let chunk: (string | number | null)[][] = [];
  let chunkBytes = 0;
  const flush = async () => {
    if (!chunk.length) return;
    await sheets.spreadsheets.values.append({
      spreadsheetId: sheetId,
      range: `${tabName}!A1`,
      valueInputOption: "USER_ENTERED",
      insertDataOption: "INSERT_ROWS",
      requestBody: {
        values: chunk.map((row) => row.map((v) => (v === null || v === undefined ? "" : v))),
      },
    });
    if (knownIds) {
      for (const row of chunk) {
        const recordId = String(row[row.length - 2] ?? "");
        if (recordId) knownIds.add(recordId);
      }
    }
    written += chunk.length;
    chunk = [];
    chunkBytes = 0;
  };

  for (const row of pending) {
    const size = Buffer.byteLength(JSON.stringify(row));
    if (chunk.length && (chunk.length >= 50 || chunkBytes + size > 1_000_000)) await flush();
    chunk.push(row);
    chunkBytes += size;
  }
  await flush();

  return written;
}

/** 시트에 이미 들어간 자료 ID를 읽어 webhook 재전송과 누락분 보충의 중복을 막습니다. */
export async function getSheetRecordIds(tabName: string): Promise<Set<string>> {
  const sheetId = process.env.GOOGLE_SHEET_ID;
  if (!sheetId) throw new Error("GOOGLE_SHEET_ID 환경변수가 없어요.");
  const auth = getAuth();
  const sheets = google.sheets({ version: "v4", auth });
  const { data } = await sheets.spreadsheets.values.get({
    spreadsheetId: sheetId,
    range: `${tabName}!A:ZZ`,
  });
  return new Set((data.values ?? []).flat().filter((value): value is string => typeof value === "string"));
}
