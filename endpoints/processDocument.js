const fs = require("fs");
const path = require("path");
const axios = require("axios");

const DOCUMENT_PATH = path.join(__dirname, "..", "upload", "pasted_content.txt");

/**
 * Read document content from file
 */
async function getDocumentContent() {
  try {
    if (!fs.existsSync(DOCUMENT_PATH)) {
      console.error(`Document not found at: ${DOCUMENT_PATH}`);
      console.log("Please create the file and add your content.");
      return null;
    }
    
    const content = fs.readFileSync(DOCUMENT_PATH, "utf8");
    
    if (!content || content.trim().length === 0) {
      console.error("Document is empty. Please add content to the file.");
      return null;
    }
    
    console.log(`Successfully read document: ${content.length} characters`);
    return content;
  } catch (error) {
    console.error("Error reading document:", error.message);
    return null;
  }
}

/**
 * Split document into chunks with overlap for better context
 */
function chunkDocument(text, chunkSize = 1000, overlap = 200) {
  const chunks = [];
  let i = 0;
  
  while (i < text.length) {
    const end = Math.min(i + chunkSize, text.length);
    let chunk = text.substring(i, end);
    
    chunk = chunk.trim();
    
    if (chunk.length > 0) {
      chunks.push(chunk);
    }
    
    i += chunkSize - overlap;
    
    if (i >= text.length) break;
  }
  
  console.log(`Created ${chunks.length} chunks from document`);
  return chunks;
}

/**
 * Generate embeddings using Jina AI (FREE, no API key needed for basic usage)
 * Alternative: Use Groq embeddings or simple TF-IDF for completely free solution
 */
async function generateEmbeddings(textChunks) {
  const embeddings = [];
  
  try {
    console.log(`Generating embeddings for ${textChunks.length} chunks...`);
    
    // Using Jina AI's free embedding API (no auth required for basic usage)
    // You can also use: nomic-ai, mixedbread-ai, or simple TF-IDF
    
    for (let i = 0; i < textChunks.length; i++) {
      const chunk = textChunks[i];
      console.log(`Processing chunk ${i + 1}/${textChunks.length}`);
      
      try {
        // Using Jina AI v2 embeddings (free, 8192 dimensions)
        const response = await axios.post(
          'https://api.jina.ai/v1/embeddings',
          {
            model: 'jina-embeddings-v2-base-en',
            input: [chunk]
          },
          {
            headers: {
              'Content-Type': 'application/json',
              // Jina allows anonymous requests with rate limits
              // For production, get free API key from: https://jina.ai/
            }
          }
        );
        
        embeddings.push({
          text: chunk,
          embedding: response.data.data[0].embedding,
        });
        
        // Small delay to respect rate limits
        await new Promise(resolve => setTimeout(resolve, 100));
        
      } catch (error) {
        console.warn(`Failed to embed chunk ${i + 1}, using fallback method`);
        // Fallback: Simple word frequency vector (TF-IDF like)
        const embedding = createSimpleEmbedding(chunk);
        embeddings.push({
          text: chunk,
          embedding: embedding,
        });
      }
    }
    
    console.log(`Successfully generated ${embeddings.length} embeddings`);
    return embeddings;
    
  } catch (error) {
    console.error("Error generating embeddings:", error.message);
    console.log("💡 Falling back to simple embedding method...");
    
    // Fallback: Use simple word-based embeddings
    return textChunks.map(chunk => ({
      text: chunk,
      embedding: createSimpleEmbedding(chunk)
    }));
  }
}

/**
 * Create simple embedding based on word frequencies (fallback method)
 * This is a basic TF-IDF-like approach that works offline
 */
function createSimpleEmbedding(text, dimensions = 384) {
  // Normalize text
  const words = text.toLowerCase()
    .replace(/[^\w\s]/g, ' ')
    .split(/\s+/)
    .filter(w => w.length > 2); // Remove short words
  
  // Create a hash-based embedding
  const embedding = new Array(dimensions).fill(0);
  
  words.forEach(word => {
    // Simple hash function to map words to dimensions
    let hash = 0;
    for (let i = 0; i < word.length; i++) {
      hash = ((hash << 5) - hash) + word.charCodeAt(i);
      hash = hash & hash; // Convert to 32-bit integer
    }
    
    const index = Math.abs(hash) % dimensions;
    embedding[index] += 1;
  });
  
  // Normalize the vector
  const magnitude = Math.sqrt(embedding.reduce((sum, val) => sum + val * val, 0));
  if (magnitude > 0) {
    for (let i = 0; i < embedding.length; i++) {
      embedding[i] /= magnitude;
    }
  }
  
  return embedding;
}

/**
 * Main function to process document and generate embeddings
 */
async function processAndEmbedDocument() {
  console.log("=".repeat(60));
  console.log("Starting document processing...");
  console.log("=".repeat(60));
  
  const documentContent = await getDocumentContent();
  if (!documentContent) {
    console.error("❌ Could not read document content. Exiting.");
    return [];
  }
  
  const chunks = chunkDocument(documentContent);
  if (chunks.length === 0) {
    console.error("❌ No chunks created from document. Exiting.");
    return [];
  }
  
  try {
    const embeddedChunks = await generateEmbeddings(chunks);
    console.log("✅ Document processing complete!");
    console.log("=".repeat(60));
    return embeddedChunks;
    
  } catch (error) {
    console.error("❌ Failed to generate embeddings:", error.message);
    return [];
  }
}

module.exports = { processAndEmbedDocument };