/**
 * Test script for RAG system
 * Run with: node test.js
 */

const axios = require('axios');

const BASE_URL = 'http://localhost:3000';

// Test queries
const testQueries = [
  "What is this document about?",
  "Summarize the main topics",
  "What are the key points?",
  "Tell me about the company",
  "What products or services are mentioned?"
];

// Colors for console output
const colors = {
  reset: '\x1b[0m',
  green: '\x1b[32m',
  red: '\x1b[31m',
  yellow: '\x1b[33m',
  blue: '\x1b[36m'
};

async function testHealth() {
  try {
    console.log(`\n${colors.blue}=== Testing Health Endpoint ===${colors.reset}`);
    const response = await axios.get(`${BASE_URL}/health`);
    console.log(`${colors.green}✓ Health check passed${colors.reset}`);
    console.log(JSON.stringify(response.data, null, 2));
    return true;
  } catch (error) {
    console.log(`${colors.red}✗ Health check failed: ${error.message}${colors.reset}`);
    return false;
  }
}

async function testRAG(query) {
  try {
    console.log(`\n${colors.blue}Query: ${query}${colors.reset}`);
    
    const startTime = Date.now();
    const response = await axios.post(`${BASE_URL}/rag`, { query });
    const duration = Date.now() - startTime;
    
    console.log(`${colors.green}✓ Response received (${duration}ms)${colors.reset}`);
    console.log(`\n${colors.yellow}Answer:${colors.reset}`);
    console.log(response.data.response);
    
    if (response.data.retrieved_chunks && response.data.retrieved_chunks.length > 0) {
      console.log(`\n${colors.yellow}Retrieved ${response.data.retrieved_chunks.length} chunks:${colors.reset}`);
      response.data.retrieved_chunks.forEach((chunk, idx) => {
        console.log(`  [${idx + 1}] Similarity: ${chunk.similarity}`);
        console.log(`      ${chunk.text.substring(0, 100)}...`);
      });
    }
    
    return true;
  } catch (error) {
    console.log(`${colors.red}✗ Query failed: ${error.response?.data?.error || error.message}${colors.reset}`);
    return false;
  }
}

async function testInvalidInputs() {
  console.log(`\n${colors.blue}=== Testing Invalid Inputs ===${colors.reset}`);
  
  const invalidTests = [
    { name: 'Empty query', data: { query: '' } },
    { name: 'Missing query', data: {} },
    { name: 'Null query', data: { query: null } },
  ];
  
  for (const test of invalidTests) {
    try {
      await axios.post(`${BASE_URL}/rag`, test.data);
      console.log(`${colors.red}✗ ${test.name} - Should have failed${colors.reset}`);
    } catch (error) {
      if (error.response?.status === 400) {
        console.log(`${colors.green}✓ ${test.name} - Correctly rejected${colors.reset}`);
      } else {
        console.log(`${colors.red}✗ ${test.name} - Unexpected error${colors.reset}`);
      }
    }
  }
}

async function runAllTests() {
  console.log(`\n${colors.blue}${'='.repeat(60)}${colors.reset}`);
  console.log(`${colors.blue}   RAG SYSTEM TEST SUITE${colors.reset}`);
  console.log(`${colors.blue}${'='.repeat(60)}${colors.reset}`);
  
  // Test 1: Health check
  const healthOk = await testHealth();
  if (!healthOk) {
    console.log(`\n${colors.red}Server is not responding. Make sure it's running!${colors.reset}`);
    console.log(`Start server with: npm start`);
    process.exit(1);
  }
  
  // Test 2: Invalid inputs
  await testInvalidInputs();
  
  // Test 3: Valid queries
  console.log(`\n${colors.blue}=== Testing Valid Queries ===${colors.reset}`);
  let successCount = 0;
  
  for (const query of testQueries) {
    const success = await testRAG(query);
    if (success) successCount++;
    
    // Wait a bit between requests
    await new Promise(resolve => setTimeout(resolve, 1000));
  }
  
  // Summary
  console.log(`\n${colors.blue}${'='.repeat(60)}${colors.reset}`);
  console.log(`${colors.blue}   TEST SUMMARY${colors.reset}`);
  console.log(`${colors.blue}${'='.repeat(60)}${colors.reset}`);
  console.log(`Total queries: ${testQueries.length}`);
  console.log(`Successful: ${colors.green}${successCount}${colors.reset}`);
  console.log(`Failed: ${colors.red}${testQueries.length - successCount}${colors.reset}`);
  console.log();
}

// Run tests
runAllTests().catch(error => {
  console.error(`${colors.red}Test suite failed: ${error.message}${colors.reset}`);
  process.exit(1);
});