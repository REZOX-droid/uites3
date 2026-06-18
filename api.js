// ============================================================
// api.js — HAZE 2.0
// ============================================================
// GPT    → nex-agi/nex-n2-pro:free         (natural conversation)
// Gemini → google/gemma-4-31b-it:free      (image prompt crafting → Pollinations)
// Claude → nvidia/nemotron-3-super-120b    (code expert)
// All image rendering → Pollinations.ai    (no key needed — FREE)
// ============================================================

const HAZE_API_ENDPOINT = "https://openrouter.ai/api/v1/chat/completions";
const OPENROUTER_API_KEY = ""; // Put your OpenRouter API key here

// -----------------------------------------------------------------
// Model registry
// -----------------------------------------------------------------
const MODEL_CONFIG = {
    gpt: {
        // Nex-N2-Pro: powerful, free, vision-enabled MoE model
        id: "nex-agi/nex-n2-pro:free",
        label: "Nex-N2-Pro",
        systemPrompt: `You are HAZE, a friendly and conversational AI assistant.
You specialise in natural, helpful conversation.
Be warm, clear, and concise. Answer questions naturally as a smart companion would.`,
    },
    gemini: {
        // Gemma (Free): used to craft creative prompts without API costs
        id: "google/gemma-4-31b-it:free",
        label: "Gemma (Free)",
        // Used only to craft a great image prompt — rendering is via Pollinations
        systemPrompt: `You are an expert AI image prompt engineer.
The user will describe an image they want. Your ONLY job is to output a single, rich, 
detailed Stable Diffusion / FLUX image generation prompt — no explanations, 
no labels, no markdown, no extra text whatsoever.
The prompt must be a single paragraph of comma-separated descriptive terms.
Include: subject, style, lighting, colors, mood, camera angle, quality boosters 
(like "masterpiece, 8k, ultra detailed, sharp focus").
Output ONLY the raw prompt text. Nothing else.`,
    },
    claude: {
        // Claude 3.5 Sonnet UI mapping to free Nvidia Nemotron model
        id: "nvidia/nemotron-3-super-120b-a12b:free",
        label: "Claude 3.5 Sonnet",
        systemPrompt: `You are HAZE, a precise and expert AI coding assistant.
You specialise in code generation, debugging, code reviews, and technical explanations.
Always wrap code in proper markdown code blocks with the correct language tag.
When asked to build a feature (like a webpage), provide ALL necessary code (HTML, CSS, JS) in full without skipping or truncating.
Explain your code clearly and concisely.`,
    },
};

// -----------------------------------------------------------------
// Conversation history & Sessions
// -----------------------------------------------------------------
let chatSessions = [];
let currentSessionId = null;

function loadSessions() {
    try {
        const stored = localStorage.getItem('haze_sessions');
        if (stored) chatSessions = JSON.parse(stored);
    } catch (e) {
        chatSessions = [];
    }
}

function saveSessions() {
    try {
        localStorage.setItem('haze_sessions', JSON.stringify(chatSessions));
    } catch (e) {
        // Quota exceeded — retry after stripping large attachment base64 data
        try {
            const stripped = chatSessions.map(s => ({
                ...s,
                uiMessages: s.uiMessages.map(msg => {
                    if (msg.type === 'user' && msg.attachments && msg.attachments.length > 0) {
                        return {
                            ...msg,
                            attachments: msg.attachments.map(att => ({
                                name: att.name,
                                mimeType: att.mimeType,
                                kind: att.kind,
                                dataUrl: null // strip heavy base64 to save space
                            }))
                        };
                    }
                    return msg;
                })
            }));
            localStorage.setItem('haze_sessions', JSON.stringify(stripped));
        } catch (e2) {
            console.warn('HAZE: Could not persist sessions (storage full):', e2);
        }
    }
    // Dispatch event so script.js can re-render the sidebar
    window.dispatchEvent(new Event('sessionsUpdated'));
}

function createSession(title) {
    const newSession = {
        id: 'session_' + Date.now(),
        title: title || 'New Chat',
        createdAt: Date.now(),
        history: { gpt: [], gemini: [], claude: [] },
        uiMessages: []
    };
    chatSessions.unshift(newSession); // add to top
    currentSessionId = newSession.id;
    saveSessions();
    return newSession;
}

function getSession(id) {
    return chatSessions.find(s => s.id === id);
}

function deleteSession(id) {
    chatSessions = chatSessions.filter(s => s.id !== id);
    if (currentSessionId === id) {
        currentSessionId = null;
    }
    saveSessions();
}

function getCurrentSession() {
    if (!currentSessionId) return null;
    return getSession(currentSessionId);
}

/**
 * Saves a UI message to a specific session.
 * @param {Object} messageObj - The message to save.
 * @param {string|null} targetSessionId - The session ID to save to.
 *   Pass the session ID captured BEFORE any async call to avoid race conditions
 *   where the user navigates away while the API is in flight.
 */
function addUiMessage(messageObj, targetSessionId) {
    const session = targetSessionId ? getSession(targetSessionId) : getCurrentSession();
    if (session) {
        session.uiMessages.push(messageObj);
        saveSessions();
    }
}

// Initialize
loadSessions();

// -----------------------------------------------------------------
// Main entry point — routes to image or text based on selected model
// -----------------------------------------------------------------
async function sendToOpenRouter(userMessage, modelKey, attachments = []) {
    if (modelKey === "gemini") {
        return await generateImage(userMessage);
    }
    return await sendTextMessage(userMessage, modelKey, attachments);
}

// -----------------------------------------------------------------
// TEXT CHAT — GPT / Claude (vision-capable)
// -----------------------------------------------------------------
async function sendTextMessage(userMessage, modelKey, attachments = []) {
    const config = MODEL_CONFIG[modelKey];
    if (!config) throw new Error(`Unknown model key: ${modelKey}`);

    const session = getCurrentSession();
    const historyArr = session ? session.history[modelKey] : [];

    // ----------------------------------------------------------------
    // Build the content for the new user message.
    // If there are image attachments, we use the multi-part vision format.
    // If there are doc attachments, we prepend extracted text to the message.
    // ----------------------------------------------------------------
    let docContext = '';
    const imageParts = [];

    if (attachments && attachments.length > 0) {
        for (const att of attachments) {
            if (att.kind === 'image') {
                // Strip the "data:<mime>;base64," prefix — API wants raw base64
                const base64Data = att.dataUrl.split(',')[1];
                imageParts.push({
                    type: 'image_url',
                    image_url: {
                        url: `data:${att.mimeType};base64,${base64Data}`,
                        detail: 'high',
                    },
                });
            } else {
                // For documents we decode the base64 text and append as context
                try {
                    const decoded = atob(att.dataUrl.split(',')[1]);
                    docContext += `\n\n[Attached file: ${att.name}]\n${decoded}`;
                } catch (_) {
                    docContext += `\n\n[Attached file: ${att.name} — binary content not readable as text]`;
                }
            }
        }
    }

    // Compose final user content
    let userContent;
    const fullText = (userMessage || '') + docContext;

    if (imageParts.length > 0) {
        // Vision format: array of content parts
        userContent = [
            { type: 'text', text: fullText || 'Please analyse the attached file(s).' },
            ...imageParts,
        ];
    } else {
        userContent = fullText || 'Please analyse the attached file(s).';
    }

    const messages = [
        { role: "system", content: config.systemPrompt },
        ...historyArr,
        { role: "user", content: userContent },
    ];

    const response = await fetch(HAZE_API_ENDPOINT, {
        method: "POST",
        headers: {
            "Content-Type": "application/json",
            "Authorization": `Bearer ${OPENROUTER_API_KEY}`,
            "HTTP-Referer": window.location.href,
            "X-Title": "HAZE 2.0 AI Workspace"
        },
        body: JSON.stringify({
            model: config.id,
            messages,
            temperature: modelKey === "claude" ? 0.3 : 0.8,
            max_tokens: modelKey === "claude" ? 8000 : 4000,
        }),
    });

    if (!response.ok) {
        const err = await response.json().catch(() => ({}));
        throw new Error(err?.error?.message || `OpenRouter API error: ${response.status}`);
    }

    const data = await response.json();
    const assistantReply = data.choices?.[0]?.message?.content;
    if (!assistantReply) throw new Error("Empty response from AI.");

    if (session) {
        // Store a text-only version of the user turn in history (base64 is too large)
        const historyUserContent = userMessage + (docContext ? docContext.substring(0, 500) + '...' : '');
        session.history[modelKey].push(
            { role: "user", content: historyUserContent },
            { role: "assistant", content: assistantReply }
        );
        if (session.history[modelKey].length > 20) {
            session.history[modelKey] = session.history[modelKey].slice(-20);
        }
        saveSessions();
    }

    return { type: "text", content: assistantReply };
}

// -----------------------------------------------------------------
// IMAGE GENERATION — Gemini refines prompt → Pollinations renders
// -----------------------------------------------------------------
async function generateImage(userMessage) {
    // Step 1: Ask Gemini to craft the best image prompt
    const config = MODEL_CONFIG["gemini"];

    const response = await fetch(HAZE_API_ENDPOINT, {
        method: "POST",
        headers: {
            "Content-Type": "application/json",
            "Authorization": `Bearer ${OPENROUTER_API_KEY}`,
            "HTTP-Referer": window.location.href,
            "X-Title": "HAZE 2.0 AI Workspace"
        },
        body: JSON.stringify({
            model: config.id,
            messages: [
                { role: "system", content: config.systemPrompt },
                { role: "user", content: userMessage },
            ],
            temperature: 0.9,
            max_tokens: 300,
        }),
    });

    if (!response.ok) {
        const err = await response.json().catch(() => ({}));
        throw new Error(err?.error?.message || `Gemini API error: ${response.status}`);
    }

    const data = await response.json();
    let imagePrompt = data.choices?.[0]?.message?.content?.trim();
    if (!imagePrompt) throw new Error("Gemini returned an empty prompt.");

    // Clean up any accidental labels Gemini might still output
    imagePrompt = imagePrompt
        .replace(/^(prompt:|image prompt:|output:|result:)/i, "")
        .trim();

    // Step 2: Build Pollinations URL (free, no key needed)
    // Encode prompt for URL safety
    const encodedPrompt = encodeURIComponent(imagePrompt);
    // width=height for square; seed randomised for variety
    const seed = Math.floor(Math.random() * 999999);
    // Use model=flux for better prompt adherence and disable double-enhancement
    const imageUrl = `https://image.pollinations.ai/prompt/${encodedPrompt}?width=768&height=768&seed=${seed}&nologo=true&enhance=false&model=flux`;

    // Keep a lightweight history entry for Gemini context
    const session = getCurrentSession();
    if (session) {
        session.history["gemini"].push(
            { role: "user", content: userMessage },
            { role: "assistant", content: `[Image generated for: ${userMessage}]` }
        );
        if (session.history["gemini"].length > 20) {
            session.history["gemini"] = session.history["gemini"].slice(-20);
        }
        saveSessions();
    }

    return {
        type: "image",
        imageUrl,
        prompt: imagePrompt,
        userRequest: userMessage,
    };
}

// -----------------------------------------------------------------
// Clear history (called on New Chat)
// -----------------------------------------------------------------
function clearConversationHistory() {
    currentSessionId = null;
}

// -----------------------------------------------------------------
// Utility helpers
// -----------------------------------------------------------------
function getModelLabel(modelKey) {
    return MODEL_CONFIG[modelKey]?.label || modelKey.toUpperCase();
}

function getModelPersonaTag(modelKey) {
    const tags = {
        gpt: "⚡ GPT-4o · Natural Chat",
        gemini: "🎨 Gemini · Image Creator",
        claude: "🧠 Claude · Code Expert",
    };
    return tags[modelKey] || "HAZE";
}
