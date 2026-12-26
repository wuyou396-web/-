/*
 * Shadowrocket 一键节点体检脚本（100% 对齐小火箭原生 cron 接口）
 * 检测项：IPPure（IP/地区/原生广播/住宅机房/风险分）+ AI 三件套 + 主流流媒体
 */

const TIMEOUT = 4000;
const UA =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1";

const AI_BLOCKED = {
  CN: 1,
  HK: 1,
  MO: 1,
  RU: 1,
  BY: 1,
  KP: 1,
  IR: 1,
  SY: 1,
  CU: 1,
  VE: 1,
};

function get(url, extraHeaders, cb) {
  var headers = Object.assign({ "User-Agent": UA }, extraHeaders || {});
  $httpClient.get(
    { url: url, headers: headers, timeout: TIMEOUT },
    function (error, response, data) {
      cb({
        error: error || null,
        status: response ? response.status || response.statusCode || 0 : 0,
        body: typeof data === "string" ? data : "",
      });
    }
  );
}

function traceLoc(body) {
  var m = body.match(/loc=([A-Z]{2})/);
  return m ? m[1] : "";
}

function riskText(score) {
  if (typeof score !== "number" || isNaN(score)) return "N/A";
  if (score <= 25) return score + " (低风险)";
  if (score <= 55) return score + " (中风险)";
  return score + " (高风险)";
}

var out = {
  ip: "IPPure: N/A",
  gpt: "ChatGPT: N/A",
  claude: "Claude: N/A",
  gemini: "Gemini: N/A",
  yt: "YouTube: N/A",
  nf: "Netflix: N/A",
  dp: "Disney+: N/A",
  tt: "TikTok: N/A",
};

var remaining = 8;

function finishOne() {
  remaining -= 1;
  if (remaining > 0) return;

  var now = new Date();
  var hh = (now.getHours() < 10 ? "0" : "") + now.getHours();
  var mm = (now.getMinutes() < 10 ? "0" : "") + now.getMinutes();

  var body = [
    out.ip,
    "──────────",
    out.gpt + " | " + out.claude,
    out.gemini + " | " + out.tt,
    out.yt + " | " + out.nf,
    out.dp,
  ].join("\n");

  $notification.post("节点体检完成 | " + hh + ":" + mm, "", body);
  $done();
}

// 1. IPPure
get("https://my.ippure.com/v1/info", { Accept: "application/json" }, function (res) {
  if (!res.error && res.body) {
    try {
      var i = JSON.parse(res.body);
      var loc = [i.city, i.region, i.countryCode].filter(Boolean).join(", ") || "Unknown";
      var ipType = (i.isBroadcast ? "广播" : "原生") + " - " + (i.isResidential ? "住宅" : "机房");
      var score = i.fraudScore !== undefined && i.fraudScore !== null ? Number(i.fraudScore) : NaN;
      out.ip = [
        "IP: " + (i.ip || "Unknown") + " (" + loc + ")",
        "属性: " + ipType + " | 风险: " + riskText(score),
        "组织: " + (i.asOrganization || "Unknown"),
      ].join("\n");
    } catch (e) {
      out.ip = "IPPure: 解析失败";
    }
  }
  finishOne();
});

// 2. ChatGPT
get("https://chatgpt.com/cdn-cgi/trace", null, function (res) {
  if (!res.error) {
    var loc = traceLoc(res.body);
    if (loc && AI_BLOCKED[loc]) out.gpt = "ChatGPT: ❌ " + loc;
    else if (loc) out.gpt = "ChatGPT: ✅ " + loc;
    else out.gpt = "ChatGPT: ⚠️ " + res.status;
  }
  finishOne();
});

// 3. Claude
get("https://claude.ai/cdn-cgi/trace", null, function (res) {
  if (!res.error) {
    var loc = traceLoc(res.body);
    if (loc && AI_BLOCKED[loc]) out.claude = "Claude: ❌ " + loc;
    else if (loc) out.claude = "Claude: ✅ " + loc;
    else out.claude = "Claude: ⚠️ " + res.status;
  }
  finishOne();
});

// 4. Gemini
get("https://gemini.google.com/", { "Accept-Language": "en-US,en;q=0.9" }, function (res) {
  if (!res.error) {
    var b = res.body;
    if (
      b.indexOf("45631641,null,true") !== -1 ||
      b.indexOf("Gemini isn't available") !== -1 ||
      b.indexOf("not available in your country") !== -1
    ) {
      out.gemini = "Gemini: ❌";
    } else if (res.status === 200) {
      var m = b.match(/,2,1,200,"([A-Z]{2,3})"/);
      out.gemini = "Gemini: ✅" + (m ? " " + m[1] : "");
    } else {
      out.gemini = "Gemini: ⚠️ " + res.status;
    }
  }
  finishOne();
});

// 5. YouTube
get("https://www.youtube.com/premium", { "Accept-Language": "en-US,en;q=0.9" }, function (res) {
  if (!res.error) {
    if (
      res.body.indexOf("YouTube Premium is not available in your country") !== -1 ||
      res.body.indexOf("www.google.cn") !== -1
    ) {
      out.yt = "YouTube: ❌";
    } else if (res.status === 200) {
      var m =
        res.body.match(/"countryCode":"([A-Z]{2})"/) ||
        res.body.match(/"GL":"([A-Z]{2})"/);
      out.yt = "YouTube: ✅" + (m ? " " + m[1] : "");
    } else {
      out.yt = "YouTube: ⚠️ " + res.status;
    }
  }
  finishOne();
});

// 6. Netflix
get("https://www.netflix.com/title/81280792", { "Accept-Language": "en-US,en;q=0.9" }, function (res) {
  if (res.error) {
    finishOne();
    return;
  }
  if (res.status === 200) {
    var m = res.body.match(/"countryCode":"([A-Z]{2})"/);
    out.nf = "Netflix: ✅" + (m ? " " + m[1] : "");
    finishOne();
  } else if (res.status === 404 || res.status === 403) {
    get("https://www.netflix.com/title/80018499", null, function (orig) {
      out.nf = orig.status === 200 ? "Netflix: ⚠️ 仅自制剧" : "Netflix: ❌";
      finishOne();
    });
  } else {
    out.nf = "Netflix: ⚠️ " + res.status;
    finishOne();
  }
});

// 7. Disney+
get("https://www.disneyplus.com/", { "Accept-Language": "en-US,en;q=0.9" }, function (res) {
  if (!res.error) {
    if (res.status === 403 || res.body.indexOf("unavailable") !== -1) {
      out.dp = "Disney+: ❌";
    } else if (res.status === 200) {
      out.dp = "Disney+: ✅";
    } else {
      out.dp = "Disney+: ⚠️ " + res.status;
    }
  }
  finishOne();
});

// 8. TikTok
get("https://www.tiktok.com/cdn-cgi/trace", null, function (res) {
  if (!res.error) {
    var loc = traceLoc(res.body);
    if (loc === "CN" || loc === "HK") out.tt = "TikTok: ❌ " + loc;
    else if (loc) out.tt = "TikTok: ✅ " + loc;
    else out.tt = res.status === 200 ? "TikTok: ✅" : "TikTok: ⚠️ " + res.status;
  }
  finishOne();
});
