const Groq = require("groq-sdk");

const groq = new Groq({ apiKey: process.env.GROQ_API_KEY });

/**
 * Generate response using Groq's LLM based on retrieved context
 * Groq is FREE and extremely fast!
 */
async function generateResponse(query, contextChunks) {
  if (!contextChunks || contextChunks.length === 0) {
    return "I don't have enough information to answer that question based on the available context.";
  }
  
  // Combine retrieved chunks into context
  const context = contextChunks
    .map((c, idx) => `[Context ${idx + 1}]:\n${c.chunk}`)
    .join("\n\n");
  
  const systemPrompt = `You are a helpful AI assistant that answers questions based ONLY on the provided context.

Important instructions:
- Only use information from the context provided
- If the answer is not in the context, clearly state that you don't have that information
- Be concise but complete in your answers
- If you're uncertain, say so
- Don't make up or infer information that isn't explicitly stated`;

  const userPrompt = `Context:
${context}

Question: ${query}

Answer:`;

  try {
    console.log("Generating response with Groq (FREE & FAST)...");
    
    const response = await groq.chat.completions.create({
      model: "llama-3.1-8b-instant", // FREE model, very fast!
      // Alternative free models:
      // - "mixtral-8x7b-32768" (longer context)
      // - "gemma2-9b-it" (Google's Gemma)
      // - "llama-3.3-70b-versatile" (more powerful)
      
      messages: [
        { role: "system", content: systemPrompt },
        { role: "user", content: userPrompt },
      ],
      temperature: 0.3, // Lower for more factual responses
      max_tokens: 500,
      top_p: 1,
      stream: false,
    });
    
    const answer = response.choices[0].message.content;
    console.log("✅ Response generated successfully with Groq!");
    
    return answer;
    
  } catch (error) {
    console.error("Error generating response:", error.message);
    
    if (error.message.includes("API key")) {
      return "Error: Invalid Groq API key. Please check your GROQ_API_KEY in the .env file.";
    }
    
    if (error.message.includes("rate limit")) {
      return "Error: Rate limit exceeded. Please wait a moment and try again.";
    }
    
    return "An error occurred while generating the response. Please try again.";
  }
}

module.exports = { generateResponse };