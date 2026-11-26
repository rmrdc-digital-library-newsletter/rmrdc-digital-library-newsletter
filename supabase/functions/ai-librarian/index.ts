import { createClient } from "npm:@supabase/supabase-js@2";
import { generateEmbedding } from "../_shared/publication-embedding.ts";

const allowedOrigins = (Deno.env.get("CORS_ALLOWED_ORIGINS") || "http://localhost:5500,http://127.0.0.1:5500,http://localhost:5501,http://127.0.0.1:5501")
  .split(",").map(origin => origin.trim()).filter(Boolean);

function headers(req: Request) {
  const origin = req.headers.get("origin") || "";
  return {
    "Access-Control-Allow-Origin": allowedOrigins.includes(origin) ? origin : allowedOrigins[0],
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Content-Type": "application/json"
  };
}

function json(req: Request, body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: headers(req) });
}

function clean(value: unknown, maxLength = 12000) {
  return typeof value === "string" ? value.trim().slice(0, maxLength) : "";
}

function safeSources(rows: Array<Record<string, any>>) {
  const seen = new Set<string>();
  return rows.filter(row => {
    const key = `${row.publication_id}:${row.page_number ?? "profile"}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  }).slice(0, 4).map(row => ({
    publication_id: row.publication_id,
    title: row.title,
    author: row.authors,
    year: row.year,
    page: row.page_number,
    evidence_type: row.evidence_type,
    relevance: Number(row.relevance || 0),
    viewer_url: row.page_number
      ? `viewer.html?id=${encodeURIComponent(row.publication_id)}#page/${Math.max(1, Number(row.page_number))}`
      : `viewer.html?id=${encodeURIComponent(row.publication_id)}`
  }));
}

Deno.serve(async req => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: headers(req) });
  if (req.method !== "POST") return json(req, { error: "Method not allowed." }, 405);

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
  if (!supabaseUrl || !anonKey) return json(req, { error: "RMRDC search is not configured." }, 503);

  const body = await req.json().catch(() => ({}));
  const question = clean(body.question, 2000);
  if (!question) return json(req, { error: "Enter a research question." }, 400);

  const client = createClient(supabaseUrl, anonKey);
  const lexicalSearch = client.rpc("search_publication_evidence", {
    p_query: question,
    p_query_embedding: null,
    p_match_count: 12
  });
  let queryEmbedding: number[] | null = null;
  const embeddingAbort = new AbortController();
  const embeddingTimeout = setTimeout(() => embeddingAbort.abort(), 3000);
  let generationFailure = "";
  try {
    queryEmbedding = await generateEmbedding(question, embeddingAbort.signal);
  } catch (error) {
    console.warn("Semantic query embedding unavailable; using full-text matches:", error);
  } finally {
    clearTimeout(embeddingTimeout);
  }

  const semanticSearch = queryEmbedding
    ? client.rpc("search_publication_evidence", {
        p_query: question,
        p_query_embedding: JSON.stringify(queryEmbedding),
        p_match_count: 12
      })
    : Promise.resolve(null);
  const [lexicalResult, semanticResult] = await Promise.all([lexicalSearch, semanticSearch]);
  if (lexicalResult.error && (!semanticResult || semanticResult.error)) {
    console.error("Publication evidence retrieval failed:", lexicalResult.error, semanticResult?.error);
    return json(req, { error: "Publication search is temporarily unavailable." }, 502);
  }

  const lexicalEvidence = (lexicalResult.data || []) as Array<Record<string, any>>;
  const semanticEvidence = (semanticResult?.data || []) as Array<Record<string, any>>;
  const candidates = [...lexicalEvidence, ...semanticEvidence]
    .reduce((unique, row) => {
      const key = `${row.publication_id}:${row.page_number ?? "profile"}`;
      const existing = unique.get(key);
      if (!existing || Number(row.relevance || 0) > Number(existing.relevance || 0)) unique.set(key, row);
      return unique;
    }, new Map<string, Record<string, any>>());
  const selected = [...candidates.values()]
    .sort((a, b) => Number(b.relevance || 0) - Number(a.relevance || 0))
    .slice(0, 4);
  const sources = safeSources(selected);
  if (!selected.length) {
    return json(req, {
      answer: "The available RMRDC knowledge base does not provide enough indexed evidence to answer this question. Try a publication title, author, raw material, location, ISBN, or DOI.",
      sources: [],
      evidenceFound: false
    });
  }

  const numberedEvidence = selected.map((row, index) => {
    const page = row.page_number ? `, page ${row.page_number}` : ", Research Intelligence Profile";
    return `[S${index + 1}] ${row.title || "Untitled publication"} — ${row.authors || "RMRDC"} (${row.year || "n.d."})${page}\n${clean(row.content, 1000)}`;
  }).join("\n\n").slice(0, 6000);

  const geminiKey = Deno.env.get("GEMINI_API_KEY");
  if (!geminiKey) {
    return json(req, {
      answer: "The AI answer service is not configured. Retrieved RMRDC evidence is shown below for manual review.",
      sources,
      evidenceFound: true,
      evidence: selected.map(row => ({ title: row.title, page: row.page_number, excerpt: clean(row.content, 700) }))
    });
  }

  let model = Deno.env.get("GEMINI_MODEL") || "gemini-3.5-flash-lite";
  if (model === "gemini-3.5-flash") {
    console.warn("Configured Gemini model is unavailable; using gemini-3.5-flash-lite.");
    model = "gemini-3.5-flash-lite";
  }
  const fallbackModel = model === "gemini-3.5-flash-lite" ? null : "gemini-3.5-flash-lite";
  const prompt = `You are a sharp, practical research analyst for RMRDC. Answer the user's actual question directly, using only the evidence provided.

Style: sound natural and specific, like a helpful expert; lead with the answer, not a generic introduction. Be concise: usually 2–5 sentences or up to 4 short bullets. Expand only when the user explicitly asks for detail. Avoid repetition, filler, generic advice, and long conclusions. Use plain text with simple Markdown only when useful.

Accuracy: do not infer facts absent from the evidence or make up statistics. Clearly say when evidence is incomplete, and identify what is and is not supported. Cite each substantive claim with the supplied source ID, e.g. [S1]. Never create a citation. If the evidence does not answer the question, say so briefly and suggest one precise search direction.

Return valid JSON with exactly one string property named "answer".

USER QUESTION:
${question}

RETRIEVED RMRDC EVIDENCE:
${numberedEvidence}`;

  try {
    const requestModel = (modelName: string) => fetch(`https://generativelanguage.googleapis.com/v1beta/models/${modelName}:generateContent?key=${geminiKey}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      signal: AbortSignal.timeout(10000),
      body: JSON.stringify({
        contents: [{ parts: [{ text: prompt }] }],
        generationConfig: {
          temperature: 0.25,
          maxOutputTokens: 1200,
          ...(modelName.startsWith("gemini-2.5-") ? { thinkingConfig: { thinkingBudget: 0 } } : {}),
          responseMimeType: "application/json",
          responseSchema: {
            type: "OBJECT",
            properties: { answer: { type: "STRING" } },
            required: ["answer"]
          }
        }
      })
    });
    let response: Response;
    let retried = false;
    try {
      response = await requestModel(model);
    } catch (error) {
      if (!(error instanceof DOMException) || error.name !== "TimeoutError") throw error;
      const retryModel = fallbackModel || model;
      console.warn(`Gemini model ${model} timed out; retrying with ${retryModel}.`);
      model = retryModel;
      retried = true;
      response = await requestModel(model);
    }
    if ((response.status === 429 || response.status === 503) && !retried) {
      const failedModel = model;
      const providerError = await response.json().catch(() => null);
      const retryModel = fallbackModel || model;
      console.warn(`Gemini model ${failedModel} returned ${response.status}; retrying with ${retryModel}.`, clean(providerError?.error?.message, 300));
      model = retryModel;
      response = await requestModel(model);
    }
    if (!response.ok) {
      generationFailure = `provider_http_${response.status}`;
      const providerError = await response.json().catch(() => null);
      console.error("Gemini generation failed:", response.status, clean(providerError?.error?.message, 300) || "No provider detail.");
      throw new Error(`Gemini returned ${response.status}.`);
    }
    let result: Record<string, any>;
    try {
      result = await response.json();
    } catch (error) {
      generationFailure = "invalid_provider_json";
      throw error;
    }
    const responseText = result?.candidates?.[0]?.content?.parts
      ?.filter((part: { thought?: boolean }) => !part.thought)
      .map((part: { text?: string }) => part.text || "")
      .join("")
      .trim();
    if (!responseText) {
      generationFailure = "empty_model_response";
      throw new Error("Gemini returned an empty answer.");
    }
    let parsed: { answer?: unknown };
    try {
      parsed = JSON.parse(responseText.replace(/^```(?:json)?\s*|\s*```$/g, ""));
    } catch (error) {
      generationFailure = "invalid_model_json";
      throw error;
    }
    const answer = clean(parsed.answer, 10000);
    if (!answer) {
      generationFailure = "empty_answer_field";
      throw new Error("Gemini returned an empty answer.");
    }
    return json(req, { answer, sources, evidenceFound: true });
  } catch (error) {
    if (!generationFailure) {
      generationFailure = error instanceof Error ? `runtime_${error.name}` : "runtime_unknown";
    }
    console.error("Grounded RMRDC answer generation failed:", generationFailure, error);
    return json(req, {
      answer: "The AI response could not be generated. The retrieved RMRDC publications are available in the sources below.",
      sources,
      evidenceFound: true
    });
  }
});
