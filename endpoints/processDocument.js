const fs = require("fs");
const path = require("path");
const axios = require("axios");
const pdf = require("pdf-parse");
const xlsx = require("xlsx");
const mammoth = require("mammoth");
const Tesseract = require("tesseract.js");
const csv = require("csv-parser");

const UPLOAD_DIR = path.join(__dirname, "..", "upload");

/**
 * Get all files from upload directory
 */
function getAllUploadedFiles() {
  if (!fs.existsSync(UPLOAD_DIR)) {
    fs.mkdirSync(UPLOAD_DIR, { recursive: true });
    console.log("Created upload directory");
    return [];
  }
  
  const files = fs.readdirSync(UPLOAD_DIR).filter(file => {
    const ext = path.extname(file).toLowerCase();
    return ['.txt', '.pdf', '.xlsx', '.xls', '.docx', '.csv', '.png', '.jpg', '.jpeg'].includes(ext);
  });
  
  return files.map(file => path.join(UPLOAD_DIR, file));
}

/**
 * Extract text from PDF
 */
async function extractFromPDF(filePath) {
  try {
    console.log(`  📄 Extracting PDF: ${path.basename(filePath)}`);
    const dataBuffer = fs.readFileSync(filePath);
    const data = await pdf(dataBuffer);
    return {
      text: data.text,
      pages: data.numpages,
      source: path.basename(filePath)
    };
  } catch (error) {
    console.error(`  ❌ Failed to extract PDF: ${error.message}`);
    return null;
  }
}

/**
 * Extract text from Excel/CSV files
 */
async function extractFromExcel(filePath) {
  try {
    console.log(`  📊 Extracting Excel: ${path.basename(filePath)}`);
    const workbook = xlsx.readFile(filePath);
    let text = "";
    
    workbook.SheetNames.forEach(sheetName => {
      const sheet = workbook.Sheets[sheetName];
      const data = xlsx.utils.sheet_to_json(sheet, { header: 1 });
      
      text += `\n\n[Sheet: ${sheetName}]\n`;
      data.forEach(row => {
        text += row.join(" | ") + "\n";
      });
    });
    
    return {
      text: text,
      sheets: workbook.SheetNames.length,
      source: path.basename(filePath)
    };
  } catch (error) {
    console.error(`  ❌ Failed to extract Excel: ${error.message}`);
    return null;
  }
}

/**
 * Extract text from Word document
 */
async function extractFromWord(filePath) {
  try {
    console.log(`  📝 Extracting Word: ${path.basename(filePath)}`);
    const result = await mammoth.extractRawText({ path: filePath });
    return {
      text: result.value,
      source: path.basename(filePath)
    };
  } catch (error) {
    console.error(`  ❌ Failed to extract Word: ${error.message}`);
    return null;
  }
}

/**
 * Extract text from CSV
 */
async function extractFromCSV(filePath) {
  return new Promise((resolve, reject) => {
    console.log(`  📋 Extracting CSV: ${path.basename(filePath)}`);
    const results = [];
    
    fs.createReadStream(filePath)
      .pipe(csv())
      .on('data', (data) => results.push(data))
      .on('end', () => {
        let text = "CSV Data:\n\n";
        
        if (results.length > 0) {
          // Headers
          text += Object.keys(results[0]).join(" | ") + "\n";
          text += "-".repeat(80) + "\n";
          
          // Rows
          results.forEach(row => {
            text += Object.values(row).join(" | ") + "\n";
          });
        }
        
        resolve({
          text: text,
          rows: results.length,
          source: path.basename(filePath)
        });
      })
      .on('error', (error) => {
        console.error(`  ❌ Failed to extract CSV: ${error.message}`);
        resolve(null);
      });
  });
}

/**
 * Extract text from Image using OCR
 */
async function extractFromImage(filePath) {
  try {
    console.log(`  🖼️  Extracting Image (OCR): ${path.basename(filePath)}`);
    console.log("     (This may take 10-30 seconds...)");
    
    const result = await Tesseract.recognize(filePath, 'eng', {
      logger: m => {
        if (m.status === 'recognizing text') {
          process.stdout.write(`\r     Progress: ${Math.round(m.progress * 100)}%`);
        }
      }
    });
    
    console.log("\n     ✓ OCR complete");
    
    return {
      text: result.data.text,
      confidence: result.data.confidence,
      source: path.basename(filePath)
    };
  } catch (error) {
    console.error(`  ❌ Failed to extract Image: ${error.message}`);
    return null;
  }
}

/**
 * Extract text from plain text file
 */
async function extractFromText(filePath) {
  try {
    console.log(`  📄 Reading Text: ${path.basename(filePath)}`);
    const text = fs.readFileSync(filePath, 'utf8');
    return {
      text: text,
      source: path.basename(filePath)
    };
  } catch (error) {
    console.error(`  ❌ Failed to read Text: ${error.message}`);
    return null;
  }
}

/**
 * Route to appropriate extractor based on file extension
 */
async function extractTextFromFile(filePath) {
  const ext = path.extname(filePath).toLowerCase();
  
  switch (ext) {
    case '.pdf':
      return await extractFromPDF(filePath);
    case '.xlsx':
    case '.xls':
      return await extractFromExcel(filePath);
    case '.docx':
      return await extractFromWord(filePath);
    case '.csv':
      return await extractFromCSV(filePath);
    case '.png':
    case '.jpg':
    case '.jpeg':
      return await extractFromImage(filePath);
    case '.txt':
      return await extractFromText(filePath);
    default:
      console.warn(`  ⚠️  Unsupported file type: ${ext}`);
      return null;
  }
}

/**
 * Process all uploaded documents
 */
async function getAllDocumentContent() {
  const files = getAllUploadedFiles();
  
  if (files.length === 0) {
    console.error("No documents found in upload/ directory");
    console.log("Please add documents: PDF, Excel, Word, CSV, or images");
    return [];
  }
  
  console.log(`\nFound ${files.length} document(s) to process:\n`);
  
  const allContent = [];
  
  for (const file of files) {
    const extracted = await extractTextFromFile(file);
    
    if (extracted && extracted.text && extracted.text.trim().length > 0) {
      allContent.push({
        source: extracted.source,
        text: extracted.text,
        metadata: {
          pages: extracted.pages,
          sheets: extracted.sheets,
          rows: extracted.rows,
          confidence: extracted.confidence
        }
      });
      console.log(`  ✓ Extracted ${extracted.text.length} characters\n`);
    }
  }
  
  return allContent;
}

/**
 * Chunk documents with source tracking
 */
function chunkDocuments(documents, chunkSize = 1000, overlap = 200) {
  const allChunks = [];
  
  documents.forEach(doc => {
    const text = doc.text;
    let i = 0;
    
    while (i < text.length) {
      const end = Math.min(i + chunkSize, text.length);
      let chunk = text.substring(i, end).trim();
      
      if (chunk.length > 0) {
        allChunks.push({
          text: chunk,
          source: doc.source,
          metadata: doc.metadata
        });
      }
      
      i += chunkSize - overlap;
      if (i >= text.length) break;
    }
  });
  
  console.log(`\nCreated ${allChunks.length} chunks from all documents`);
  return allChunks;
}

/**
 * Generate embeddings with Jina AI (FREE)
 */
async function generateEmbeddings(chunks) {
  const embeddings = [];
  
  try {
    console.log(`\nGenerating embeddings for ${chunks.length} chunks...`);
    
    // Process in batches of 10 to avoid rate limits
    const batchSize = 10;
    
    for (let i = 0; i < chunks.length; i += batchSize) {
      const batch = chunks.slice(i, i + batchSize);
      const batchTexts = batch.map(c => c.text);
      
      console.log(`  Batch ${Math.floor(i/batchSize) + 1}/${Math.ceil(chunks.length/batchSize)}`);
      
      try {
        const response = await axios.post(
          'https://api.jina.ai/v1/embeddings',
          {
            model: 'jina-embeddings-v2-base-en',
            input: batchTexts
          },
          {
            headers: { 'Content-Type': 'application/json' }
          }
        );
        
        for (let j = 0; j < batch.length; j++) {
          embeddings.push({
            text: batch[j].text,
            source: batch[j].source,
            metadata: batch[j].metadata,
            embedding: response.data.data[j].embedding
          });
        }
        
        await new Promise(resolve => setTimeout(resolve, 200));
        
      } catch (error) {
        console.warn(`  ⚠️  Batch failed, using fallback...`);
        
        for (const chunk of batch) {
          embeddings.push({
            text: chunk.text,
            source: chunk.source,
            metadata: chunk.metadata,
            embedding: createSimpleEmbedding(chunk.text)
          });
        }
      }
    }
    
    console.log(`✅ Generated ${embeddings.length} embeddings\n`);
    return embeddings;
    
  } catch (error) {
    console.error("Error generating embeddings:", error.message);
    return chunks.map(chunk => ({
      text: chunk.text,
      source: chunk.source,
      metadata: chunk.metadata,
      embedding: createSimpleEmbedding(chunk.text)
    }));
  }
}

/**
 * Fallback: Simple embedding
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
 * Main function
 */
async function processAndEmbedDocument() {
  console.log("=".repeat(70));
  console.log("📚 STOCK MARKET RAG - MULTI-DOCUMENT PROCESSOR");
  console.log("=".repeat(70));
  
  // Extract all documents
  const documents = await getAllDocumentContent();
  
  if (documents.length === 0) {
    console.error("\n❌ No valid documents found!");
    console.log("\n💡 Add documents to the upload/ folder:");
    console.log("   - PDF files (.pdf)");
    console.log("   - Excel files (.xlsx, .xls)");
    console.log("   - Word documents (.docx)");
    console.log("   - CSV files (.csv)");
    console.log("   - Images (.png, .jpg)\n");
    return [];
  }
  
  console.log(`\n✅ Successfully extracted ${documents.length} document(s)`);
  
  // Chunk documents
  const chunks = chunkDocuments(documents);
  
  if (chunks.length === 0) {
    console.error("❌ No chunks created!");
    return [];
  }
  
  // Generate embeddings
  const embeddedChunks = await generateEmbeddings(chunks);
  
  console.log("=".repeat(70));
  console.log("✅ PROCESSING COMPLETE!");
  console.log(`   Documents: ${documents.length}`);
  console.log(`   Chunks: ${embeddedChunks.length}`);
  console.log("=".repeat(70));
  
  return embeddedChunks;
}

module.exports = { processAndEmbedDocument, getAllUploadedFiles };