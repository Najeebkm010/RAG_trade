const axios = require("axios");
const { cosineSimilarity } = require("../utils");

/**
 * Generate embedding for user query
 * Using Jina AI free embeddings (same as document embeddings)
 */
async function getQueryEmbedding(query) {
  try {
    console.log(`Generating embedding for query: "${query}"`);
    
    // Using Jina AI v2 embeddings (free)
    const response = await axios.post(
      'https://api.jina.ai/v1/embeddings',
      {
        model: 'jina-embeddings-v2-base-en',
        input: [query]
      },
      {
        headers: {
          'Content-Type': 'application/json',
        }
      }
    );
    
    return response.data.data[0].embedding;
    
  } catch (error) {
    console.warn("Jina API failed, using fallback embedding method");
    // Fallback to simple embedding
    return createSimpleEmbedding(query);
  }
}

/**
 * Fallback: Simple embedding method (same as in processDocument.js)
 */
function createSimpleEmbedding(text, dimensions = 384) {
  const words = text.toLowerCase()
    .replace(/[^\w\s]/g, ' ')
    .split(/\s+/)
    .filter(w => w.length > 2);
  
  const embedding = new Array(dimensions).fill(0);
  
  words.forEach(word => {
    let hash = 0;
    for (let i = 0; i < word.length; i++) {
      hash = ((hash << 5) - hash) + word.charCodeAt(i);
      hash = hash & hash;
    }
    
    const index = Math.abs(hash) % dimensions;
    embedding[index] += 1;
  });
  
  const magnitude = Math.sqrt(embedding.reduce((sum, val) => sum + val * val, 0));
  if (magnitude > 0) {
    for (let i = 0; i < embedding.length; i++) {
      embedding[i] /= magnitude;
    }
  }
  
  return embedding;
}

/**
 * Retrieve top K most relevant chunks based on cosine similarity
 */
function retrieveTopK(queryEmbedding, embeddedChunks, k = 3) {
  if (!queryEmbedding || !embeddedChunks || embeddedChunks.length === 0) {
    console.warn("Invalid input for retrieveTopK");
    return [];
  }
  
  console.log(`Searching through ${embeddedChunks.length} chunks...`);
  
  const scoredChunks = embeddedChunks
    .map((chunk) => ({
      chunk: chunk.text,
      similarity: cosineSimilarity(queryEmbedding, chunk.embedding),
    }))
    .sort((a, b) => b.similarity - a.similarity);
  
  const topResults = scoredChunks.slice(0, k);
  
  console.log(`Top ${k} chunks retrieved with similarities:`, 
    topResults.map(r => r.similarity.toFixed(4))
  );
  
  const threshold = 0.3;
  const filteredResults = topResults.filter(r => r.similarity >= threshold);
  
  if (filteredResults.length === 0) {
    console.warn(`No chunks found with similarity >= ${threshold}`);
  }
  
  return filteredResults.length > 0 ? filteredResults : topResults;
}

module.exports = { getQueryEmbedding, retrieveTopK };