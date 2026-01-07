import FirecrawlApp from '@mendable/firecrawl-js';

interface BrandAnalysisResult {
  brandVoiceSummary: string | null;
  toneTraits: string[];
  targetAudience: string | null;
  industries: string[];
  topics: string[];
  brandKeywords: string[];
}

export class FirecrawlService {
  private app: FirecrawlApp | null = null;
  private maxRetries = 3;

  constructor() {
    const apiKey = process.env.FIRECRAWL_API_KEY;
    if (apiKey) {
      this.app = new FirecrawlApp({ apiKey });
    }
  }

  private ensureInitialized(): void {
    if (!this.app) {
      throw new Error('Firecrawl service is not initialized. Please set FIRECRAWL_API_KEY environment variable.');
    }
  }

  private async sleep(ms: number): Promise<void> {
    return new Promise(resolve => setTimeout(resolve, ms));
  }

  private isRetryableError(error: any): boolean {
    const message = error?.message || String(error);
    return message.includes('No response received') || 
           message.includes('timeout') || 
           message.includes('network') ||
           message.includes('ECONNRESET') ||
           message.includes('ETIMEDOUT');
  }

  private async scrapeWithRetry(url: string, options: any): Promise<any> {
    let lastError: Error | null = null;
    
    for (let attempt = 0; attempt < this.maxRetries; attempt++) {
      try {
        console.log(`Firecrawl scrape attempt ${attempt + 1}/${this.maxRetries} for ${url}`);
        // Use the v2 scrape() method instead of the deprecated scrapeUrl()
        const result = await this.app!.scrape(url, {
          ...options,
          timeout: 60000 // 60 second timeout
        });
        // v2 API returns data directly, wrap for compatibility
        return { success: true, ...result };
      } catch (error: any) {
        lastError = error;
        console.error(`Firecrawl attempt ${attempt + 1} failed:`, error.message);
        
        if (this.isRetryableError(error) && attempt < this.maxRetries - 1) {
          const waitTime = Math.pow(2, attempt) * 1000; // exponential backoff: 1s, 2s, 4s
          console.log(`Retrying in ${waitTime / 1000} seconds...`);
          await this.sleep(waitTime);
        } else if (!this.isRetryableError(error)) {
          throw error; // non-retryable error
        }
      }
    }
    
    throw lastError || new Error('Max retries reached');
  }

  async analyzeWebsite(url: string): Promise<BrandAnalysisResult> {
    this.ensureInitialized();
    
    try {
      // Scrape the website to get content with retry logic
      const scrapeResult = await this.scrapeWithRetry(url, {
        formats: ['markdown', 'html']
      });

      if (!scrapeResult.success || !scrapeResult.markdown) {
        throw new Error('Failed to scrape website content');
      }

      // Extract structured brand information using Firecrawl's extract feature (v2 API)
      const extractResult = await this.app!.extract({
        urls: [url],
        prompt: `Analyze this website and extract brand profile information. Provide:
1. A concise brand voice summary (2-3 sentences describing the brand's personality and communication style)
2. Tone traits that describe the brand (e.g., Professional, Friendly, Authoritative, Casual, Inspirational, Educational)
3. Target audience description
4. Primary industries the brand operates in
5. Main topics and themes the brand focuses on
6. Key brand keywords and phrases that represent the brand`,
        schema: {
          type: 'object',
          properties: {
            brandVoiceSummary: { type: 'string' },
            toneTraits: { 
              type: 'array', 
              items: { type: 'string' } 
            },
            targetAudience: { type: 'string' },
            industries: { 
              type: 'array', 
              items: { type: 'string' } 
            },
            topics: { 
              type: 'array', 
              items: { type: 'string' } 
            },
            brandKeywords: { 
              type: 'array', 
              items: { type: 'string' } 
            }
          },
          required: ['brandVoiceSummary', 'toneTraits', 'targetAudience', 'industries', 'topics', 'brandKeywords']
        }
      });

      if (!extractResult || !extractResult.data) {
        throw new Error('Failed to extract brand information');
      }

      // Process and return the results (v2 API returns data directly)
      const data = extractResult.data as any;
      
      return {
        brandVoiceSummary: data.brandVoiceSummary || null,
        toneTraits: Array.isArray(data.toneTraits) ? data.toneTraits : [],
        targetAudience: data.targetAudience || null,
        industries: Array.isArray(data.industries) ? data.industries : [],
        topics: Array.isArray(data.topics) ? data.topics : [],
        brandKeywords: Array.isArray(data.brandKeywords) ? data.brandKeywords : []
      };
    } catch (error) {
      console.error('Error analyzing website with Firecrawl:', error);
      throw new Error(`Failed to analyze website: ${error instanceof Error ? error.message : 'Unknown error'}`);
    }
  }

  async scrapeContent(url: string): Promise<{ markdown: string; html: string; metadata: any }> {
    this.ensureInitialized();
    
    try {
      const result = await this.scrapeWithRetry(url, {
        formats: ['markdown', 'html']
      });

      if (!result.success) {
        throw new Error('Failed to scrape website');
      }

      return {
        markdown: result.markdown || '',
        html: result.html || '',
        metadata: result.metadata || {}
      };
    } catch (error) {
      console.error('Error scraping content with Firecrawl:', error);
      throw new Error(`Failed to scrape content: ${error instanceof Error ? error.message : 'Unknown error'}`);
    }
  }
}

export const firecrawlService = new FirecrawlService();
