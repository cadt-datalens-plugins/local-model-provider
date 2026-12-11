// local-model-provider：把本机跑着的 OpenAI 兼容服务接成虚拟模型账号。
//
// 为什么需要它：预测下一句 / 自动标题 / 上下文摘要这类「辅助任务」每次都发一整段上下文，
// 用云端大模型不仅慢（思考链会吃掉预算）还要钱。本机跑一个 3B~7B 的小模型就够用，
// 而且完全离线。应用本身不内置任何本地推理引擎（单 exe、零依赖），所以这里走插件：
// 只注册账号，推理交给 Ollama / llama.cpp / LM Studio。
//
// 边界（见 docs/plugins/README.md「注册 AI provider」）：
//  - 虚拟账号只在内存里，不写 ai-config.json；禁用插件即消失。
//  - account / model 在注册时固定，改端口或模型名要改本文件并重新加载插件。
//  - prepare(ctx) 必须同步返回，只允许 extraHeaders / extraBody 两个白名单字段。
(function () {
    'use strict';

    if (typeof cadt.registerAIProvider !== 'function') {
        try { cadt.flash('应用版本过低：本地模型接入插件需要支持 registerAIProvider 的版本'); } catch (e) {}
        return;
    }

    // 三个常用本地服务。端口都是各家默认值，改过的照自己的改。
    const PROVIDERS = [
        {
            id: 'ollama',
            name: '本地 · Ollama',
            baseURL: 'http://127.0.0.1:11434/v1',
            hint: 'ollama serve 默认 11434；模型名要与 `ollama list` 里的一致（下面的都是常见默认标签）',
            models: [
                {model: 'qwen2.5:3b', contextWindow: 32768, outputWindow: 4096},
                {model: 'qwen2.5:7b', contextWindow: 32768, outputWindow: 4096},
                {model: 'qwen2.5-coder:7b', contextWindow: 32768, outputWindow: 4096},
                {model: 'llama3.2:3b', contextWindow: 131072, outputWindow: 4096},
                {model: 'gemma3:4b', contextWindow: 131072, outputWindow: 4096},
            ],
        },
        {
            id: 'llamacpp',
            name: '本地 · llama.cpp server',
            baseURL: 'http://127.0.0.1:8080/v1',
            hint: 'llama-server 默认 8080；服务端只加载一个模型，模型名随意填，应用侧的上下文长度按启动参数算',
            models: [
                {model: 'local-model', contextWindow: 32768, outputWindow: 4096},
            ],
        },
        {
            id: 'lmstudio',
            name: '本地 · LM Studio',
            baseURL: 'http://127.0.0.1:1234/v1',
            hint: 'LM Studio 本地服务器默认 1234；模型名要与界面上加载的那个 ID 完全一致（如 qwen2.5-7b-instruct）',
            models: [
                {model: 'qwen2.5-7b-instruct', contextWindow: 32768, outputWindow: 4096},
                {model: 'llama-3.2-3b-instruct', contextWindow: 131072, outputWindow: 4096},
            ],
        },
    ];

    for (const p of PROVIDERS) {
        cadt.registerAIProvider({
            id: p.id,
            name: p.name,
            account: {
                provider: 'openai',
                baseURL: p.baseURL,
                apiKey: '',
                temperature: 0.7,
                // 直连：本机服务不该经过系统代理（开着梯子时 127.0.0.1 也可能被转走而失败）。
                proxy: 'direct',
            },
            models: p.models,
            // 本地小模型大多是「不思考」的普通模型；这里不再注入 reasoning_effort：
            // 各家本地服务对未知字段的处理不一致（llama.cpp 会直接 400），
            // 真要关思考请用模型本身（如 Ollama 的 think:false 版本的模型）。
            prepare() {
                return {};
            },
        });
    }

    // ---------- 命令：使用说明 ----------
    const GUIDE = [
        '# 本地模型接入（Ollama / llama.cpp / LM Studio）',
        '',
        '已注册三个虚拟账号：',
        '',
        '| 账号 | 默认地址 | 说明 |',
        '|---|---|---|',
        ...PROVIDERS.map((p) => '| ' + p.name + ' | ' + p.baseURL + ' | ' + p.hint + ' |'),
        '',
        '## 三步用起来',
        '',
        '1. 起一个本地服务（任选其一）：',
        '   - Ollama：`ollama serve`，再 `ollama pull qwen2.5:3b`',
        '   - llama.cpp：`llama-server -m model.gguf -c 32768 --port 8080`',
        '   - LM Studio：开发者 → 启动本地服务器',
        '2. 设置 → AI 助手 → 模型账号：确认出现「本地 · …」账号；模型名对不上就在设置里新增一个模型条目。',
        '3. 设置 → AI 助手 → 模型：「辅助任务模型」选这个本地账号 —— 预测下一句 / 自动标题 / 上下文摘要就都走本地了。',
        '',
        '## 为什么不内置推理引擎',
        '',
        '应用是单 exe、零依赖：不打包 Chromium / Node，也不打包 ONNX 运行时与模型权重。',
        '本地推理交给用户已经装好的服务，插件只做「账号接线」，体积为零。',
        '',
        '## 建议',
        '',
        '- 预测下一句要的是**快**：优先 3B 级、显式不思考的模型（如 qwen2.5:3b），首 token 通常 0.3~1s。',
        '- 7B 思考模型（deepseek-r1 一类）在本地会慢到没有意义，不要指给辅助任务模型。',
        '- 上下文窗口按模型真实能力填，应用会按它判断「预测请求塞不塞得下」。',
    ].join('\n');

    cadt.addCommand({
        id: 'local-model-guide',
        label: '本地模型接入 · 使用说明',
        run() {
            cadt.openVirtualDoc('本地模型接入 · 使用说明', GUIDE);
        },
    });

    // ---------- 命令：探测本机服务 ----------
    // 用 curl（Windows 10+ 自带）而不是 fetch：插件页面是应用自己的源，
    // 直连 127.0.0.1 的跨源请求会被 CORS 挡掉，读到的只有错误。
    // 注意 runCommandSync 在宿主侧是异步绑定（返回 Promise），必须 await。
    async function probe(url) {
        let res = null;
        try {
            res = await cadt.runCommandSync({exe: 'curl', args: ['-s', '-m', '2', url], timeoutMs: 4000});
        } catch (e) {
            return {ok: false, text: String((e && e.message) || e)};
        }
        if (!res || res.code !== 0) return {ok: false, text: (res && (res.stderr || res.stdout)) || 'curl 失败'};
        const text = String(res.stdout || '').trim();
        if (!text) return {ok: false, text: '无响应'};
        return {ok: true, text};
    }

    function parseOllamaModels(text) {
        try {
            const data = JSON.parse(text);
            const list = (data && data.models) || [];
            return list.map((m) => String((m && (m.name || m.model)) || '')).filter(Boolean);
        } catch (e) {
            return [];
        }
    }

    cadt.addCommand({
        id: 'local-model-probe',
        label: '本地模型接入 · 检查本机服务',
        async run() {
            const lines = ['# 本机 OpenAI 兼容服务探测', '', '探测时间：' + new Date().toLocaleString(), ''];
            for (const p of PROVIDERS) {
                const base = p.baseURL.replace(/\/v1$/, '');
                const target = p.id === 'ollama' ? base + '/api/tags' : base + '/v1/models';
                const r = await probe(target);
                lines.push('## ' + p.name + '（' + p.baseURL + '）');
                if (!r.ok) {
                    lines.push('- ❌ 未响应：' + String(r.text).slice(0, 200).replace(/\s+/g, ' '));
                } else if (p.id === 'ollama') {
                    const models = parseOllamaModels(r.text);
                    lines.push(models.length ? '- ✅ 可用模型：' + models.join('、') : '- ✅ 已响应，但没有已下载的模型（`ollama pull …`）');
                } else {
                    lines.push('- ✅ 已响应：' + r.text.slice(0, 300).replace(/\s+/g, ' '));
                }
                lines.push('');
            }
            lines.push('> 端口改过的话，改插件 main.js 里的 `baseURL` 再重新加载插件。');
            cadt.openVirtualDoc('本地模型服务探测', lines.join('\n'));
        },
    });
})();
