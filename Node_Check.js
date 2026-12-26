/*
 * Shadowrocket 一键节点体检脚本（IPPure 纯净度 + AI 三件套 + 主流流媒体）
 * 适用方式：保存至 iCloud Drive/Shadowrocket/Script/node_check.js
 *          或在 Shadowrocket「配置 -> 脚本」中新建后，由快捷指令「运行指定路径的 cron 脚本」调用
 */

const TIMEOUT_MS = 5000;
const UA =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1";

const AI_BLOCKED_REGIONS = new Set([
  "CN",
  "HK",
  "MO",
  "RU",
  "BY",
  "KP",
  "IR",
  "SY",
  "CU",
  "VE",
]);

function httpGet(url, headers = {}) {
  return new Promise((resolve) => {
    let finished = false;
    const timer = setTimeout(() => {
      if (!finished) {
        finished = true;
        resolve({ error: "timeout", status: 0, body: "", headers: {} });
      }
    }, TIMEOUT_MS);

    $httpClient.get(
      {
        url,
        headers: Object.assign({ "User-Agent": UA }, headers),
      },
      (error, response, data) => {
        if (finished) return;
        finished = true;
        clearTimeout(timer);
        resolve({
          error: error || null,
          status: response ? response.status || response.statusCode || 0 : 0,
          headers: (response && response.headers) || {},
          body: typeof data === "string" ? data : "",
        });
      }
    );
  });
}

function parseTraceLoc(body) {
  const m = body.match(/loc=([A-Z]{2})/);
  return m ? m[1] : "";
}

function riskLabel(score) {
  if (typeof score !== "number" || Number.isNaN(score)) return "未知";
  if (score <= 25) return "低风险";
  if (score <= 55) return "中风险";
  return "高风险";
}

async function checkIPPure() {
  const res = await httpGet("https://my.ippure.com/v1/info", {
    Accept: "application/json",
  });
  if (res.error || !res.body) {
    return "IPPure：N/A（请求失败或超时）";
  }
  try {
    const info = JSON.parse(res.body);
    const ip = info.ip || "未知";
    const loc = [info.country, info.city].filter(Boolean).join(", ") || "未知";
    const org = info.asOrganization || info.org || "未知";
    const isRes =
      info.isResidential === true || info.isResidential === 1
        ? "住宅家宽"
        : "机房/非住宅";
    const score =
      info.fraudScore !== undefined && info.fraudScore !== null
        ? Number(info.fraudScore)
        : NaN;
    const scoreText = Number.isNaN(score)
      ? "N/A"
      : `${score} (${riskLabel(score)})`;

    return [
      `IP：${ip} (${loc})`,
      `属性：${isRes} | 风险分：${scoreText}`,
      `运营商：${org}`,
    ].join("\n");
  } catch (e) {
    return "IPPure：N/A（解析失败）";
  }
}

async function checkChatGPT() {
  const [traceRes, webRes] = await Promise.all([
    httpGet("https://chatgpt.com/cdn-cgi/trace"),
    httpGet("https://ios.chat.openai.com/public-api/mobile/server_status/v1"),
  ]);
  if (traceRes.error && webRes.error) return "ChatGPT：N/A";
  const loc = parseTraceLoc(traceRes.body);
  if (loc && AI_BLOCKED_REGIONS.has(loc)) {
    return `ChatGPT：❌ 不支持 (${loc})`;
  }
  if (webRes.status === 200 || traceRes.status === 200) {
    return `ChatGPT：✅ 解锁${loc ? ` (${loc})` : ""}`;
  }
  if (webRes.status === 403 || traceRes.status === 403) {
    return `ChatGPT：❌ 拒绝访问${loc ? ` (${loc})` : ""}`;
  }
  return `ChatGPT：⚠️ 状态 ${webRes.status || traceRes.status}`;
}

async function checkClaude() {
  const res = await httpGet("https://claude.ai/cdn-cgi/trace");
  if (res.error) return "Claude：N/A";
  const loc = parseTraceLoc(res.body);
  if (!loc) return `Claude：⚠️ 未知 (HTTP ${res.status})`;
  if (AI_BLOCKED_REGIONS.has(loc)) {
    return `Claude：❌ 不支持 (${loc})`;
  }
  return `Claude：✅ 解锁 (${loc})`;
}

async function checkGemini() {
  const res = await httpGet("https://gemini.google.com/", {
    "Accept-Language": "en-US,en;q=0.9",
  });
  if (res.error) return "Gemini：N/A";
  const body = res.body;
  if (
    body.includes("45631641,null,true") ||
    body.includes("Gemini isn't available") ||
    body.includes("not available in your country")
  ) {
    return "Gemini：❌ 不支持当前地区";
  }
  const regionMatch = body.match(/,2,1,200,"([A-Z]{2,3})"/);
  const loc = regionMatch ? regionMatch[1] : "";
  if (res.status === 200) {
    return `Gemini：✅ 解锁${loc ? ` (${loc})` : ""}`;
  }
  return `Gemini：⚠️ 状态 ${res.status}`;
}

async function checkYouTube() {
  const res = await httpGet("https://www.youtube.com/premium", {
    "Accept-Language": "en-US,en;q=0.9",
  });
  if (res.error) return "YouTube：N/A";
  if (
    res.body.includes("YouTube Premium is not available in your country") ||
    res.body.includes("www.google.cn")
  ) {
    return "YouTube：❌ 不支持";
  }
  const m =
    res.body.match(/"countryCode":"([A-Z]{2})"/) ||
    res.body.match(/"GL":"([A-Z]{2})"/);
  const loc = m ? m[1] : "";
  if (res.status === 200) {
    return `YouTube：✅ 解锁${loc ? ` (${loc})` : ""}`;
  }
  return `YouTube：⚠️ 状态 ${res.status}`;
}

async function checkNetflix() {
  const nonOrig = await httpGet("https://www.netflix.com/title/81280792", {
    "Accept-Language": "en-US,en;q=0.9",
  });
  if (nonOrig.error) return "Netflix：N/A";
  if (nonOrig.status === 200) {
    const m = nonOrig.body.match(/"countryCode":"([A-Z]{2})"/);
    return `Netflix：✅ 完整解锁${m ? ` (${m[1]})` : ""}`;
  }
  if (nonOrig.status === 404 || nonOrig.status === 403) {
    const orig = await httpGet("https://www.netflix.com/title/80018499");
    if (orig.status === 200) {
      return "Netflix：⚠️ 仅自制剧";
    }
    return "Netflix：❌ 不支持";
  }
  return `Netflix：⚠️ 状态 ${nonOrig.status}`;
}

async function checkDisney() {
  const res = await httpGet("https://www.disneyplus.com/", {
    "Accept-Language": "en-US,en;q=0.9",
  });
  if (res.error) return "Disney+：N/A";
  if (res.status === 403 || res.body.includes("unavailable")) {
    return "Disney+：❌ 不支持";
  }
  if (res.status === 200) {
    return "Disney+：✅ 可访问";
  }
  return `Disney+：⚠️ 状态 ${res.status}`;
}

async function checkTikTok() {
  const res = await httpGet("https://www.tiktok.com/cdn-cgi/trace");
  if (res.error) return "TikTok：N/A";
  const loc = parseTraceLoc(res.body);
  if (loc === "CN" || loc === "HK") {
    return `TikTok：❌ 不支持 (${loc})`;
  }
  if (loc) {
    return `TikTok：✅ 解锁 (${loc})`;
  }
  return res.status === 200 ? "TikTok：✅ 可访问" : `TikTok：⚠️ 状态 ${res.status}`;
}

(async () => {
  const now = new Date();
  const hh = String(now.getHours()).padStart(2, "0");
  const mm = String(now.getMinutes()).padStart(2, "0");

  const [ipText, gpt, claude, gemini, yt, nf, dp, tt] = await Promise.all([
    checkIPPure(),
    checkChatGPT(),
    checkClaude(),
    checkGemini(),
    checkYouTube(),
    checkNetflix(),
    checkDisney(),
    checkTikTok(),
  ]);

  const content = [
    ipText,
    "──────────",
    `${gpt}`,
    `${claude}`,
    `${gemini}`,
    "──────────",
    `${yt}`,
    `${nf}`,
    `${dp}`,
    `${tt}`,
  ].join("\n");

  $done({
    title: `节点体检完成 | ${hh}:${mm}`,
    content,
  });
})();