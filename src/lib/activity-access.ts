import { ObjectId } from "mongodb";
import { getDb } from "@/lib/mongodb";

export interface ListActivitiesOptions {
  userId: string;
  page: number;
  limit: number;
  sort: Record<string, 1 | -1>;
  from: string | null;
  to: string | null;
  /** Omit powerCurve. The agent list uses this; the session list does not. */
  summary?: boolean;
}

export async function listActivities(options: ListActivitiesOptions) {
  const db = await getDb();
  const filter: Record<string, unknown> = { userId: options.userId };

  if (options.from || options.to) {
    const dateFilter: Record<string, Date> = {};
    if (options.from) dateFilter.$gte = new Date(options.from);
    if (options.to) dateFilter.$lte = new Date(options.to);
    filter.activityDate = dateFilter;
  }

  const cursor = db.collection("activities").find(filter).sort(options.sort);
  if (options.summary) {
    cursor.project({ powerCurve: 0 });
  }

  const [activities, total] = await Promise.all([
    cursor
      .skip((options.page - 1) * options.limit)
      .limit(options.limit)
      .toArray(),
    db.collection("activities").countDocuments(filter),
  ]);

  return { activities, total };
}

/** Activity document plus its 5-second stream, or null when the ride is not this user's. */
export async function getActivityWithStreams(userId: string, id: string) {
  const db = await getDb();
  const activity = await db.collection("activities").findOne({
    _id: new ObjectId(id),
    userId,
  });

  if (!activity) return null;

  const streams = await db.collection("activity_streams").findOne({
    activityId: id,
  });

  return { activity, streams };
}
