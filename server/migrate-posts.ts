import { db } from "./db";
import { posts, socialProfiles } from "@shared/schema";
import { sql, eq, and, isNotNull } from "drizzle-orm";

async function migratePosts() {
  console.log("Starting post migration...");
  
  // Find all posts with multiple profileIds
  const multiProfilePosts = await db
    .select()
    .from(posts)
    .where(
      and(
        isNotNull(posts.profileIds),
        sql`array_length(${posts.profileIds}, 1) > 1`
      )
    );

  console.log(`Found ${multiProfilePosts.length} posts to migrate`);

  if (multiProfilePosts.length === 0) {
    console.log("No posts to migrate!");
    return;
  }

  // Get all profiles to map profileId to platform
  const allProfiles = await db.select().from(socialProfiles);
  const profileMap = new Map(
    allProfiles.map(p => [p.id, p.platform])
  );

  let migratedCount = 0;
  let errorCount = 0;

  for (const post of multiProfilePosts) {
    try {
      console.log(`\nMigrating post ${post.id} with ${post.profileIds?.length} profiles`);
      
      // Use original post ID as batchId
      const batchId = post.id;
      
      // Validate all profileIds have platform mappings before creating posts
      for (const profileId of (post.profileIds || [])) {
        if (!profileMap.get(profileId)) {
          throw new Error(
            `Cannot migrate post ${post.id}: profileId ${profileId} not found in socialProfiles table. ` +
            `Migration aborted to prevent data loss. Please ensure all profiles exist before retrying.`
          );
        }
      }
      
      // Create separate post for each profileId
      const newPosts = (post.profileIds || []).map((profileId) => {
        const platform = profileMap.get(profileId)!; // Safe after validation above
        
        return {
          tenantId: post.tenantId,
          userId: post.userId,
          content: post.content,
          mediaUrls: post.mediaUrls,
          profileId: profileId,
          platform: platform,
          platforms: [platform], // Keep legacy field populated
          profileIds: [profileId], // Keep legacy field populated
          batchId: batchId,
          status: post.status,
          scheduledFor: post.scheduledFor,
          publishedAt: post.publishedAt,
          engagement: post.engagement,
          postResults: post.postResults,
          processingAttempts: post.processingAttempts,
          maxAttempts: post.maxAttempts,
          nextAttemptAt: post.nextAttemptAt,
          processingUntil: post.processingUntil,
          agentId: post.agentId,
          lastError: post.lastError,
          errorType: post.errorType,
          userTimezone: post.userTimezone,
          clientRequestId: post.clientRequestId,
        };
      });

      // Insert new posts in transaction
      await db.transaction(async (tx) => {
        // Insert all new posts
        for (const newPost of newPosts) {
          if (newPost) {
            await tx.insert(posts).values(newPost);
          }
        }
        
        // Delete the old multi-profile post
        await tx.delete(posts).where(eq(posts.id, post.id));
      });

      console.log(`✓ Successfully migrated post ${post.id} into ${newPosts.length} separate posts with batchId ${batchId}`);
      migratedCount++;
    } catch (error) {
      console.error(`✗ Error migrating post ${post.id}:`, error);
      errorCount++;
    }
  }

  console.log(`\n=== Migration Summary ===`);
  console.log(`Total posts to migrate: ${multiProfilePosts.length}`);
  console.log(`Successfully migrated: ${migratedCount}`);
  console.log(`Errors: ${errorCount}`);
  console.log(`=========================`);
}

// Run migration
migratePosts()
  .then(() => {
    console.log("\nMigration complete!");
    process.exit(0);
  })
  .catch((error) => {
    console.error("\nMigration failed:", error);
    process.exit(1);
  });
