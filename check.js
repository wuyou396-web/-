/*
 * Shadowrocket 超轻量串行节点体检脚本（防 iOS 扩展内存溢出）
 * 检测项：IPPure（IP/地区/原生广播/住宅机房/风险分）+ ChatGPT / Claude / Gemini / TikTok / YouTube / Netflix / Disney+
 */

var TIMEOUT = 2500;
var UA =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1";

var AI_BLOCKED = {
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
    function (err, resp, data) {
      var status = resp ? resp.status || resp.statusCode || 0 : 0;
      var body = typeof data === "string" ? data : "";
      cb(err || null, status, body);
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

var out = {};

var tasks = [
  // 1. IPPure (~300B)
  function (next) {
    get("https://my.ippure.com/v1/info", { Accept: "application/json" }, function (err, status, body) {
      if (!err && body) {
        try {
          var i = JSON.parse(body);
          var loc = [i.city, i.region, i.countryCode].filter(Boolean).join(", ") || "Unknown";
          var attr = (i.isBroadcast ? "广播" : "原生") + " - " + (i.isResidential ? "住宅" : "机房");
          var score = i.fraudScore !== undefined && i.fraudScore !== null ? Number(i.fraudScore) : NaN;
          out.ip =
            "IP: " + (i.ip || "Unknown") + " (" + loc + ")\n" +
            "属性: " + attr + " | 风险: " + riskText(score) + "\n" +
            "组织: " + (i.asOrganization || "Unknown");
        } catch (e) {
          out.ip = "IPPure: 解析失败";
        }
      } else {
        out.ip = "IPPure: N/A";
      }
      next();
    });
  },

  // 2. ChatGPT (~200B)
  function (next) {
    get("https://chatgpt.com/cdn-cgi/trace", null, function (err, status, body) {
      if (err) {
        out.gpt = "ChatGPT: N/A";
      } else {
        var loc = traceLoc(body);
        if (loc && AI_BLOCKED[loc]) out.gpt = "ChatGPT: ❌ " + loc;
        else if (loc) out.gpt = "ChatGPT: ✅ " + loc;
        else out.gpt = "ChatGPT: ⚠️ " + status;
      }
      next();
    });
  },

  // 3. Claude (~200B)
  function (next) {
    get("https://claude.ai/cdn-cgi/trace", null, function (err, status, body) {
      if (err) {
        out.claude = "Claude: N/A";
      } else {
        var loc = traceLoc(body);
        if (loc && AI_BLOCKED[loc]) out.claude = "Claude: ❌ " + loc;
        else if (loc) out.claude = "Claude: ✅ " + loc;
        else out.claude = "Claude: ⚠️ " + status;
      }
      next();
    });
  },

  // 4. TikTok (~200B)
  function (next) {
    get("https://www.tiktok.com/cdn-cgi/trace", null, function (err, status, body) {
      if (err) {
        out.tt = "TikTok: N/A";
      } else {
        var loc = traceLoc(body);
        if (loc === "CN" || loc === "HK") out.tt = "TikTok: ❌ " + loc;
        else if (loc) out.tt = "TikTok: ✅ " + loc;
        else out.tt = status === 200 ? "TikTok: ✅" : "TikTok: ⚠️ " + status;
      }
      next();
    });
  },

  // 5. Gemini
  function (next) {
    get("https://gemini.google.com/", { "Accept-Language": "en-US,en;q=0.9" }, function (err, status, body) {
      if (err) {
        out.gemini = "Gemini: N/A";
      } else if (
        body.indexOf("45631641,null,true") !== -1 ||
        body.indexOf("Gemini isn't available") !== -1 ||
        body.indexOf("not available in your country") !== -1
      ) {
        out.gemini = "Gemini: ❌";
      } else if (status === 200) {
        var m = body.match(/,2,1,200,"([A-Z]{2,3})"/);
        out.gemini = "Gemini: ✅" + (m ? " " + m[1] : "");
      } else {
        out.gemini = "Gemini: ⚠️ " + status;
      }
      next();
    });
  },

  // 6. Netflix
  function (next) {
    get("https://www.netflix.com/title/81280792", { "Accept-Language": "en-US,en;q=0.9" }, function (err, status, body) {
      if (err) {
        out.nf = "Netflix: N/A";
        next();
      } else if (status === 200) {
        var m = body.match(/"countryCode":"([A-Z]{2})"/);
        out.nf = "Netflix: ✅" + (m ? " " + m[1] : "");
        next();
      } else if (status === 404 || status === 403) {
        get("https://www.netflix.com/title/80018499", null, function (e2, s2) {
          out.nf = !e2 && s2 === 200 ? "Netflix: ⚠️ 仅自制剧" : "Netflix: ❌";
          next();
        });
      } else {
        out.nf = "Netflix: ⚠️ " + status;
        next();
      }
    });
  },

  // 7. YouTube
  function (next) {
    get("https://www.youtube.com/premium", { "Accept-Language": "en-US,en;q=0.9" }, function (err, status, body) {
      if (err) {
        out.yt = "YouTube: N/A";
      } else if (
        body.indexOf("YouTube Premium is not available in your country") !== -1 ||
        body.indexOf("www.google.cn") !== -1
      ) {
        out.yt = "YouTube: ❌";
      } else if (status === 200) {
        var m = body.match(/"countryCode":"([A-Z]{2})"/) || body.match(/"GL":"([A-Z]{2})"/);
        out.yt = "YouTube: ✅" + (m ? " " + m[1] : "");
      } else {
        out.yt = "YouTube: ⚠️ " + status;
      }
      next();
    });
  },

  // 8. Disney+
  function (next) {
    get("https://www.disneyplus.com/", { "Accept-Language": "en-US,en;q=0.9" }, function (err, status, body) {
      if (err) out.dp = "Disney+: N/A";
      else if (status === 403 || body.indexOf("unavailable") !== -1) out.dp = "Disney+: ❌";
      else if (status === 200) out.dp = "Disney+: ✅";
      else out.dp = "Disney+: ⚠️ " + status;
      next();
    });
  },
];

var idx = 0;
function runNext() {
  if (idx >= tasks.length) {
    var now = new Date();
    var hh = (now.getHours() < 10 ? "0" : "") + now.getHours();
    var mm = (now.getMinutes() < 10 ? "0" : "") + now.getMinutes();
    var text = [
      out.ip,
      "──────────",
      out.gpt + " | " + out.claude,
      out.gemini + " | " + out.tt,
      out.yt + " | " + out.nf,
      out.dp,
    ].join("\n");
    $notification.post("节点体检完成 | " + hh + ":" + mm, "", text);
    $done();
    return;
  }
  var fn = tasks[idx++];
  fn(runNext);
}

runNext();