require("dotenv").config();
const express = require("express");
const multer = require("multer");
const path = require("path");
const fs = require("fs");
const { processAndEmbedDocument, getAllUploadedFiles } = require("./endpoints/processDocument");
const { getQueryEmbedding, retrieveTopK } = require("./generation/retrieve");
const { generateResponse } = require("./document chunks/generate");

const app = express();
const port = process.env.PORT || 3000;

app.use(express.json());

let embeddedDocumentChunks = [];

// Configure file upload
const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    const uploadDir = path.join(__dirname, "upload");
    if (!fs.existsSync(uploadDir)) {
      fs.mkdirSync(uploadDir, { recursive: true });
    }
    cb(null, uploadDir);
  },
  filename: (req, file, cb) => {
    const uniqueName = Date.now() + '-' + file.originalname;
    cb(null, uniqueName);
  }
});

const upload = multer({
  storage: storage,
  limits: { fileSize: 50 * 1024 * 1024 }, // 50MB limit
  fileFilter: (req, file, cb) => {
    const allowedTypes = ['.pdf', '.xlsx', '.xls', '.docx', '.txt', '.csv', '.png', '.jpg', '.jpeg'];
    const ext = path.extname(file.originalname).toLowerCase();
    
    if (allowedTypes.includes(ext)) {
      cb(null, true);
    } else {
      cb(new Error(`File type ${ext} not supported. Allowed: ${allowedTypes.join(', ')}`));
    }
  }
});

/**
 * Initialize system
 */
async function initializeAndStartServer() {
  console.log("\n🚀 Initializing STOCK MARKET RAG SYSTEM...\n");
  
  if (!process.env.GROQ_API_KEY) {
    console.error("❌ GROQ_API_KEY not found!");
    console.log("Get your FREE key: https://console.groq.com/keys\n");
    process.exit(1);
  }
  
  try {
    embeddedDocumentChunks = await processAndEmbedDocument();
    
    if (embeddedDocumentChunks.length === 0) {
      console.log("⚠️  No documents loaded. Upload files to get started.\n");
    }
  } catch (error) {
    console.error("❌ Initialization error:", error.message);
  }
  
  // Health check endpoint
  app.get("/health", (req, res) => {
    const uploadedFiles = getAllUploadedFiles();
    res.json({
      status: "ok",
      documents_loaded: uploadedFiles.length,
      embeddings_count: embeddedDocumentChunks.length,
      supported_formats: ['.pdf', '.xlsx', '.xls', '.docx', '.txt', '.csv', '.png', '.jpg'],
      message: embeddedDocumentChunks.length > 0 
        ? "Stock Market RAG ready - Ask about your stocks!" 
        : "No documents loaded. Upload stock data to begin.",
      provider: "Groq (Free & Fast)"
    });
  });
  
  // Upload endpoint
  app.post("/upload", upload.array('files', 10), async (req, res) => {
    try {
      if (!req.files || req.files.length === 0) {
        return res.status(400).json({ error: "No files uploaded" });
      }
      
      console.log(`\n📤 Received ${req.files.length} file(s)`);
      const uploadedFiles = req.files.map(f => f.filename);
      
      // Reprocess all documents
      console.log("\n🔄 Reprocessing all documents...\n");
      embeddedDocumentChunks = await processAndEmbedDocument();
      
      res.json({
        success: true,
        message: `${req.files.length} file(s) uploaded and processed`,
        files: uploadedFiles,
        total_chunks: embeddedDocumentChunks.length
      });
      
    } catch (error) {
      console.error("Upload error:", error);
      res.status(500).json({ error: error.message });
    }
  });
  
  // Delete document endpoint
  app.delete("/documents/:filename", async (req, res) => {
    try {
      const filename = req.params.filename;
      const filePath = path.join(__dirname, "upload", filename);
      
      if (fs.existsSync(filePath)) {
        fs.unlinkSync(filePath);
        console.log(`\n🗑️  Deleted: ${filename}`);
        
        // Reprocess remaining documents
        embeddedDocumentChunks = await processAndEmbedDocument();
        
        res.json({
          success: true,
          message: `Deleted ${filename}`,
          remaining_documents: getAllUploadedFiles().length
        });
      } else {
        res.status(404).json({ error: "File not found" });
      }
    } catch (error) {
      res.status(500).json({ error: error.message });
    }
  });
  
  // List documents endpoint
  app.get("/documents", (req, res) => {
    const files = getAllUploadedFiles();
    const fileDetails = files.map(file => ({
      name: path.basename(file),
      size: fs.statSync(file).size,
      uploaded: fs.statSync(file).mtime,
      type: path.extname(file)
    }));
    
    res.json({
      total: files.length,
      files: fileDetails
    });
  });
  
  // Main RAG endpoint - Stock Market Specific
  app.post("/analyze", async (req, res) => {
    const { query, stock } = req.body;
    
    // Validate query
    if (!query) {
      return res.status(400).json({ 
        error: "Query parameter is required.",
        examples: [
          { query: "What is the P/E ratio of Reliance?" },
          { query: "Should I buy TCS at current levels?" },
          { query: "What's the support level for HDFC Bank?" },
          { stock: "INFY", query: "What does the analysis say?" }
        ]
      });
    }
    
    if (embeddedDocumentChunks.length === 0) {
      return res.status(503).json({ 
        error: "No documents loaded. Please upload stock market data first.",
        hint: "Use POST /upload to add documents"
      });
    }
    
    try {
      // Enhance query with stock ticker if provided
      let enhancedQuery = query;
      if (stock) {
        enhancedQuery = `${stock}: ${query}`;
      }
      
      console.log(`\n💹 Stock Query: "${enhancedQuery}"`);
      
      // Generate query embedding
      const queryEmbedding = await getQueryEmbedding(enhancedQuery);
      if (!queryEmbedding) {
        return res.status(500).json({ error: "Failed to generate query embedding" });
      }
      
      // Retrieve relevant chunks (increase k for better context)
      const k = 5; // Get more chunks for comprehensive analysis
      const retrievedChunks = retrieveTopK(queryEmbedding, embeddedDocumentChunks, k);
      
      if (retrievedChunks.length === 0) {
        return res.status(200).json({ 
          query: query,
          stock: stock,
          response: "No relevant information found. Try uploading more documents about this stock.",
          retrieved_chunks: []
        });
      }
      
      // Generate response
      const generatedAnswer = await generateResponse(enhancedQuery, retrievedChunks);
      
      res.status(200).json({
        query: query,
        stock: stock,
        response: generatedAnswer,
        sources: [...new Set(retrievedChunks.map(c => c.source))], // Unique sources
        retrieved_chunks: retrievedChunks.map(c => ({ 
          text: c.chunk.substring(0, 150) + "...",
          similarity: parseFloat(c.similarity.toFixed(4)),
          source: c.source
        })),
        metadata: {
          chunks_analyzed: retrievedChunks.length,
          total_documents: getAllUploadedFiles().length,
          confidence: retrievedChunks[0].similarity > 0.7 ? "High" : 
                     retrievedChunks[0].similarity > 0.5 ? "Medium" : "Low"
        }
      });
      
      console.log("✅ Analysis complete\n");
      
    } catch (error) {
      console.error("❌ Error:", error);
      res.status(500).json({ error: error.message });
    }
  });
  
  // Trading signal endpoint (specialized)
  app.post("/trading-signal", async (req, res) => {
    const { stock, action } = req.body; // action: buy, sell, hold
    
    if (!stock) {
      return res.status(400).json({ error: "Stock ticker required" });
    }
    
    const queries = {
      buy: `What does the analysis say about buying ${stock}? What are the entry points and stop loss levels?`,
      sell: `According to the documents, when should I sell ${stock}? What are the target prices?`,
      hold: `Should I hold ${stock}? What does the fundamental and technical analysis indicate?`
    };
    
    const query = queries[action] || `Give me a complete analysis of ${stock} including buy/sell recommendations`;
    
    try {
      const queryEmbedding = await getQueryEmbedding(query);
      const retrievedChunks = retrieveTopK(queryEmbedding, embeddedDocumentChunks, 5);
      
      if (retrievedChunks.length === 0) {
        return res.json({ 
          stock: stock,
          signal: "INSUFFICIENT_DATA",
          message: "Upload more documents about this stock for analysis"
        });
      }
      
      const analysis = await generateResponse(query, retrievedChunks);
      
      res.json({
        stock: stock,
        action: action,
        analysis: analysis,
        sources: [...new Set(retrievedChunks.map(c => c.source))],
        confidence: retrievedChunks[0].similarity > 0.7 ? "High" : "Medium"
      });
      
    } catch (error) {
      res.status(500).json({ error: error.message });
    }
  });
  
  // 404 handler
  app.use((req, res) => {
    res.status(404).json({
      error: "Endpoint not found",
      available_endpoints: {
        "GET /health": "System status",
        "GET /documents": "List uploaded documents",
        "POST /upload": "Upload stock documents (PDF, Excel, Word, CSV, Images)",
        "POST /analyze": "Ask questions about stocks",
        "POST /trading-signal": "Get buy/sell/hold signals",
        "DELETE /documents/:filename": "Remove a document"
      }
    });
  });
  
  // Start server
  app.listen(port, () => {
    console.log("\n" + "=".repeat(70));
    console.log("💹 STOCK MARKET RAG SYSTEM");
    console.log("=".repeat(70));
    console.log(`🎉 Server: http://localhost:${port}`);
    console.log(`📊 Documents: ${getAllUploadedFiles().length} loaded`);
    console.log(`🧠 Embeddings: ${embeddedDocumentChunks.length} chunks ready`);
    console.log("=".repeat(70));
    console.log("\n📋 Available Endpoints:");
    console.log(`   GET  /health              - Check system status`);
    console.log(`   GET  /documents           - List all uploaded files`);
    console.log(`   POST /upload              - Upload stock documents`);
    console.log(`   POST /analyze             - Analyze stocks & ask questions`);
    console.log(`   POST /trading-signal      - Get buy/sell signals`);
    console.log(`   DELETE /documents/:file   - Remove a document`);
    console.log("\n💡 Example Usage:");
    console.log(`   # Upload documents`);
    console.log(`   curl -F "files=@reliance.pdf" http://localhost:${port}/upload`);
    console.log(`\n   # Analyze a stock`);
    console.log(`   curl -X POST http://localhost:${port}/analyze \\`);
    console.log(`     -H "Content-Type: application/json" \\`);
    console.log(`     -d '{"stock": "RELIANCE", "query": "What is the P/E ratio?"}'`);
    console.log(`\n   # Get trading signal`);
    console.log(`   curl -X POST http://localhost:${port}/trading-signal \\`);
    console.log(`     -H "Content-Type: application/json" \\`);
    console.log(`     -d '{"stock": "TCS", "action": "buy"}'`);
    console.log("\n🔑 Supported File Types:");
    console.log("   📄 PDF, 📊 Excel/CSV, 📝 Word, 🖼️ Images (PNG/JPG)");
    console.log("\n⚡ Powered by: Groq (FREE) + Jina AI Embeddings");
    console.log("=".repeat(70) + "\n");
  });
}

// Start the server
initializeAndStartServer().catch(error => {
  console.error("Fatal error:", error);
  process.exit(1);
});