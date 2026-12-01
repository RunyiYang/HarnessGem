---
name: nano-banana-image
description: "用 Nano Banana 系列制作图片，或为这个生成器编写图像提示词。Use for image generation, composition, typography and visual variants."
---

从用户的用途决定画面的构图。海报先确定标题、留白和主体位置；图解先列出要显示的关系和准确标签；照片提示词应交代视角、场景和光线。保留用户指定的文案、语言和必须出现的细节。

用户要成图时，调用内置工具 `insait_generate_image`，将完整描述放入 `prompt`。用户只要提示词时，在聊天中交付提示词即可。按用户指定的版本设置 `model`：

| 用户指定 | 工具模型 ID |
| --- | --- |
| Nano Banana 初代 | `gemini-2.5-flash-image` |
| Nano Banana Pro | `gemini-3-pro-image` |
| Nano Banana 2 | `gemini-3.1-flash-image` |
| Nano Banana 2 Lite | `gemini-3.1-flash-lite-image` |
| Nano Banana 2.1 | `gemini-nano-banana-2.1` |

未指定版本时省略模型参数，交由服务端选择默认版本。这个工具接收文字，参考图的特征需从当前可见附件中提取并写进提示词。如果用户要求精确保留原图像素、人物身份或局部蒙版，说明当前工具能完成的重绘范围。成功后图片随消息显示；生成出错时给出实际原因并等用户决定是否重试。
