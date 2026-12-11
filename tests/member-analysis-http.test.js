const assert = require("node:assert/strict")
const { EventEmitter } = require("node:events")
const https = require("node:https")
const http = require("node:http")

process.env.MEMBER_ANALYSIS_PROVIDER = "aliyun"
process.env.MEMBER_ANALYSIS_MODEL = "qwen3.6-plus"
process.env.ALIYUN_API_KEY = "test-key-not-real"
process.env.BACKEND_ACCESS_TOKEN = ""
const { server } = require("../server")
const originalRequest = https.request
const originalSetTimeout = global.setTimeout
global.setTimeout = (callback, delay, ...args) => originalSetTimeout(callback, delay === 120000 ? 40 : delay, ...args)
let mode = "success"
let calls = 0
https.request = (options, callback) => {
  calls += 1
  assert.equal(options.timeout, 120000)
  const req = new EventEmitter()
  req.write = payload => {
    const body = JSON.parse(payload)
    assert.equal(body.enable_thinking, false)
    assert.equal(body.max_tokens, 1024)
    assert.equal(body.messages[0].content.filter(item => item.type === "image_url").length, 3)
  }
  req.destroy = error => req.emit("error", error)
  req.end = () => process.nextTick(() => {
    if (mode === "deadline") return
    if (mode === "timeout") return req.emit("timeout")
    if (mode === "network") return req.emit("error", new Error("Connection reset"))
    const res = new EventEmitter()
    res.statusCode = mode === "upstream" ? 429 : 200
    callback(res)
    if (mode === "aborted") return res.emit("aborted")
    if (mode === "invalid") {
      res.emit("data", "not-json-private-payload")
      return res.emit("end")
    }
    res.emit("data", JSON.stringify(mode === "upstream" ? { error: { message: "Rate limit" } } : {
      choices: [{ message: { content: JSON.stringify({ bodyFatChange: "24% to 23%", weightChange: "", postureChange: "", analysisSummary: "test" }) } }]
    }))
    res.emit("end")
  })
  return req
}
function request() {
  return new Promise((resolve, reject) => {
    const req = http.request({ host: "127.0.0.1", port: server.address().port, path: "/api/analyze-member-images", method: "POST", headers: { "Content-Type": "application/json" } }, res => {
      let body = ""
      res.on("data", chunk => { body += chunk })
      res.on("end", () => resolve({ status: res.statusCode, body: JSON.parse(body) }))
    })
    req.on("error", reject)
    req.end(JSON.stringify({ memberName: "test-private-name", imagesBase64: [1, 2, 3].map(n => `data:image/jpeg;base64,test${n}`) }))
  })
}
;(async () => {
  await new Promise(resolve => server.listen(0, "127.0.0.1", resolve))
  try {
    const success = await request()
    assert.equal(success.status, 200)
    assert.equal(success.body.analysis.bodyFatChange, "24% to 23%")
    mode = "timeout"
    const timeout = await request()
    assert.equal(timeout.status, 504)
    assert.equal(timeout.body.code, "MEMBER_ANALYSIS_TIMEOUT")
    assert.match(timeout.body.error, /1 张/)
    assert.ok(timeout.body.requestId)
    mode = "upstream"
    assert.equal((await request()).status, 502)
    mode = "network"
    assert.equal((await request()).body.code, "MEMBER_ANALYSIS_FAILED")
    mode = "deadline"
    assert.equal((await request()).body.code, "MEMBER_ANALYSIS_TIMEOUT", "deadline must cover a request with no socket events")
    mode = "aborted"
    assert.equal((await request()).status, 502)
    mode = "invalid"
    const invalid = await request()
    assert.equal(invalid.status, 502)
    assert.ok(!invalid.body.error.includes("private-payload"))
    assert.equal(calls, 7, "one upstream call per request; no hidden retry")
    console.log("member analysis HTTP tests passed")
  } finally {
    https.request = originalRequest
    global.setTimeout = originalSetTimeout
    await new Promise(resolve => server.close(resolve))
  }
})().catch(error => { console.error(error); process.exitCode = 1 })
