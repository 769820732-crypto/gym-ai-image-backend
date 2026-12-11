# 健身场馆 AI 图片生成后端

这是给小程序使用的 Node.js 图片生成后端。

## 本地运行

先配置环境变量：

```powershell
$env:OPENAI_API_KEY="你的 OpenAI API Key"
```

## 火山方舟 / 豆包图像模型配置

如果要把装修效果图从硅基流动 Qwen 切到火山方舟 Seedream/SeedEdit，在 Railway 的 Variables 里配置：

```text
IMAGE_PROVIDER=volcengine
ARK_API_KEY=你的火山方舟 API Key
OPENAI_BASE_URL=https://ark.cn-beijing.volces.com/api/v3
IMAGE_MODEL=doubao-seedream-4-0-250828
IMAGE_EDIT_MODEL=doubao-seedream-4-0-250828
```

说明：

- `IMAGE_PROVIDER=volcengine` 会让后端请求火山方舟 `/api/v3/images/generations`。
- `ARK_API_KEY` 只放在后端，不要放进小程序前端。
- `IMAGE_EDIT_MODEL` 用于用户上传门店图后的图生图/编辑链路。
- 用户上传 1-3 张门店参考图时，Volcengine 链路会把这些图片作为 `image` 数组传给 Seedream，帮助模型同时参考多个视角。
- 如果火山控制台给你的模型 ID 不同，以控制台开通的正式模型 ID 为准。
- 不配置 `IMAGE_PROVIDER` 时，后端仍保持原来的 OpenAI 兼容模式，默认走硅基流动。

## 会员月总结图片分析配置

2026-12-11 超时优化：阿里云 Qwen3.6 Plus/Flash 图片识别显式使用 `enable_thinking=false` 和 `max_tokens=1024`，不改变其他供应商请求。仍将最多三张图作为一次请求，不增加模型自动重试。除通信超时外增加120秒总等待上限，超时返回504和中文处理建议。日志只记录请求ID、模型、图片数、耗时和结果，不记录姓名、图片或密钥。通过本地模拟测试；部署状态以 `/health` 的 `memberAnalysisRevision=2026-12-11-fast-extraction-v2` 回读为准。

成本与验证：无新增模型调用、数据库或周期任务；一次请求仍调用一次模型。配套小程序本地改动禁止分析中重复提交并取消网络自动重试，需发布客户端才能生效；旧客户端仍可能自动重试一次。新版按100/1000次操作每日的示例规模，为100/1000次模型调用，30日为3000/30000次，手动重试另计。请求量增量为0，输出上限降低不代表实际账单已下降；输入图片Token、Railway运行/流量及新增每请求一行日志的费用需实际用量核验，非腾讯云资源点计费。未购买资源、修改预算或调用真实模型，真实图片质量、耗时与完整计费日成本验收待完成。

会员月总结里的体测图、围度图、体态图识别可以单独使用阿里云百炼，不影响火山方舟装修效果图生成：

```text
MEMBER_ANALYSIS_PROVIDER=aliyun
ALIYUN_API_KEY=你的阿里云百炼 API Key
MEMBER_ANALYSIS_MODEL=qwen3.6-plus
```

说明：

- `MEMBER_ANALYSIS_PROVIDER=aliyun` 只影响 `/api/analyze-member-images`。
- `ALIYUN_API_KEY` 只放在后端，不要放进小程序前端。
- `MEMBER_ANALYSIS_MODEL` 建议先用在线体验验证过的视觉理解模型。
- `/api/generate-image` 仍继续使用 `IMAGE_PROVIDER`、`IMAGE_MODEL` 和 `IMAGE_EDIT_MODEL`。

## 接口安全配置

后端支持可选访问令牌，防止公开部署后的图片生成接口被随意调用：

```text
BACKEND_ACCESS_TOKEN=一段足够长的随机字符串
```

配置后，请求 `POST /api/generate-image` 必须带其中一种请求头：

```text
Authorization: Bearer 一段足够长的随机字符串
```

或：

```text
X-Backend-Token: 一段足够长的随机字符串
```

注意：

- `BACKEND_ACCESS_TOKEN` 只能放在后端环境变量里。
- 不要把 `OPENAI_API_KEY`、`ARK_API_KEY` 或 `BACKEND_ACCESS_TOKEN` 写进小程序前端代码。
- 如果暂时不配置 `BACKEND_ACCESS_TOKEN`，接口会保持旧行为，不做访问令牌校验。

启动服务：

```powershell
npm start
```

健康检查：

```text
http://localhost:8787/health
```

生成图片接口：

```text
POST http://localhost:8787/api/generate-image
```

请求体：

```json
{
  "prompt": "Square 1:1 WeChat Moments fitness poster image, premium deep red style, clean professional gym.",
  "size": "1024x1024"
}
```

会员数据分析图识别接口：

```text
POST http://localhost:8787/api/analyze-member-images
```

请求体：

```json
{
  "memberName": "小雅",
  "imagesBase64": ["data:image/jpeg;base64,..."]
}
```

返回：

```json
{
  "ok": true,
  "analysis": {
    "bodyFatChange": "从24%下降到22.8%",
    "weightChange": "从58kg下降到56.5kg",
    "postureChange": "圆肩前伸改善，站姿更挺拔",
    "analysisSummary": "体脂和体态均有改善，可继续保持训练频率。"
  }
}
```

返回：

```json
{
  "ok": true,
  "imageBase64": "..."
}
```

## 部署建议

微信小程序不能直接请求普通 HTTP，本地测试除外。正式上线需要：

1. 部署到支持 HTTPS 的服务器。
2. 配置合法域名。
3. 在微信公众平台后台添加 request 合法域名。
4. 后端保存 OpenAI API Key，不要放在小程序前端。

可选平台：

- 腾讯云轻量服务器
- 腾讯云云托管
- 阿里云 ECS
- Render
- Railway
- Fly.io

## 小程序接入

后续把小程序里的云函数调用替换为：

```js
wx.request({
  url: "https://你的域名/api/generate-image",
  method: "POST",
  data: {
    prompt,
    size: "1024x1024"
  }
})
```
