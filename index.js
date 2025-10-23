require("dotenv").config();
const express = require("express");
const { processAndEmbedDocument } = require("./endpoints/processDocument");
const { getQueryEmbedding, retrieveTopK } = require("./generation/retrieve");
const { generateResponse } = require("./document chunks/generate");

const app = express();
const port = process.env.PORT || 3000;

app.use(express.json());

let embeddedDocumentChunks = [];

/**
 * Initialize and start the server
 */
async function initializeAndStartServer() {
  console.log("\n🚀 Initializing RAG system with Groq (FREE & FAST)...");
  console.log("📄 Processing document and generating embeddings...\n");
  
  // Check for API key
  if (!process.env.GROQ_API_KEY) {
    console.error("❌ ERROR: GROQ_API_KEY not found in environment variables!");
    console.log("💡 Please create a .env file with your Groq API key:");
    console.log("   GROQ_API_KEY=your_groq_api_key_here");
    console.log("\n🔑 Get your FREE API key from: https://console.groq.com/keys\n");
    process.exit(1);
  }
  
  // Process document and generate embeddings
  try {
    embeddedDocumentChunks = await processAndEmbedDocument();
    
    if (embeddedDocumentChunks.length === 0) {
      console.error("⚠️  WARNING: No embeddings generated. RAG functionality will be limited.");
      console.log("💡 Make sure upload/pasted_content.txt exists and has content.\n");
    } else {
      console.log(`✅ Success! Generated ${embeddedDocumentChunks.length} embeddings.\n`);
    }
  } catch (error) {
    console.error("❌ Failed to initialize RAG system:", error.message);
    console.log("⚠️  Server will start but RAG endpoint may not work properly.\n");
  }
  
  // Health check endpoint
  app.get("/health", (req, res) => {
    res.json({
      status: "ok",
      embeddings_loaded: embeddedDocumentChunks.length,
      message: embeddedDocumentChunks.length > 0 
        ? "RAG system ready (Groq - FREE)" 
        : "No embeddings loaded",
      provider: "Groq (Free & Fast)",
      model: "llama-3.1-8b-instant"
    });
  });
  
  // Main RAG endpoint
  app.post("/rag", async (req, res) => {
    const { query } = req.body;
    
    // Validate query
    if (!query) {
      return res.status(400).json({ 
        error: "Query parameter is required.",
        example: { query: "What is this document about?" }
      });
    }
    
    if (typeof query !== 'string' || query.trim().length === 0) {
      return res.status(400).json({ 
        error: "Query must be a non-empty string." 
      });
    }
    
    // Check if embeddings are available
    if (embeddedDocumentChunks.length === 0) {
      return res.status(503).json({ 
        error: "Document embeddings not available. Please ensure the document was processed correctly on startup.",
        hint: "Check server logs for initialization errors."
      });
    }
    
    try {
      console.log(`\n📝 New query received: "${query}"`);
      
      // Step 1: Generate query embedding
      const queryEmbedding = await getQueryEmbedding(query);
      if (!queryEmbedding) {
        return res.status(500).json({ 
          error: "Failed to generate query embedding. Please try again." 
        });
      }
      
      // Step 2: Retrieve top K relevant chunks
      const k = 3;
      const retrievedChunks = retrieveTopK(queryEmbedding, embeddedDocumentChunks, k);
      
      if (retrievedChunks.length === 0) {
        return res.status(200).json({ 
          query: query,
          response: "No relevant information found in the document for your query.",
          retrieved_chunks: [],
          provider: "Groq (Free)"
        });
      }
      
      // Step 3: Generate response using Groq LLM (FREE!)
      const generatedAnswer = await generateResponse(query, retrievedChunks);
      
      // Return results
      res.status(200).json({
        query: query,
        response: generatedAnswer,
        retrieved_chunks: retrievedChunks.map(c => ({ 
          text: c.chunk.substring(0, 200) + (c.chunk.length > 200 ? "..." : ""),
          similarity: parseFloat(c.similarity.toFixed(4))
        })),
        metadata: {
          chunks_retrieved: retrievedChunks.length,
          total_chunks: embeddedDocumentChunks.length,
          provider: "Groq",
          model: "llama-3.1-8b-instant",
          cost: "FREE"
        }
      });
      
      console.log("✅ Response sent successfully\n");
      
    } catch (error) {
      console.error("❌ Error in /rag endpoint:", error);
      res.status(500).json({ 
        error: "Internal server error during RAG process.",
        message: error.message
      });
    }
  });
  
  // 404 handler
  app.use((req, res) => {
    res.status(404).json({
      error: "Endpoint not found",
      available_endpoints: {
        health: "GET /health",
        rag: "POST /rag"
      }
    });
  });
  
  // Start server
  app.listen(port, () => {
    console.log("=".repeat(60));
    console.log(`🎉 RAG Server running on http://localhost:${port}`);
    console.log(`💚 Using Groq API - FREE & FAST!`);
    console.log("=".repeat(60));
    console.log("\nAvailable endpoints:");
    console.log(`  GET  /health - Check system status`);
    console.log(`  POST /rag    - Ask questions about your document`);
    console.log("\nExample query:");
    console.log(`  curl -X POST http://localhost:${port}/rag \\`);
    console.log(`    -H "Content-Type: application/json" \\`);
    console.log(`    -d '{"query": "What is this document about?"}'`);
    console.log("\n💡 Groq Free Tier Limits:");
    console.log("   • 30 requests/minute");
    console.log("   • 14,400 requests/day");
    console.log("   • 1,000,000 tokens/day");
    console.log("\n");
  });
}

// Start the server
initializeAndStartServer().catch(error => {
  console.error("Fatal error starting server:", error);
  process.exit(1);
});