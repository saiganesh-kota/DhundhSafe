/* DhundhSafe WebSocket Lambda: shared live road for Driver + Warden.
   $connect stores connection in DynamoDB, $disconnect removes it,
   default route broadcasts room state / warden actions to the room. */
import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import { DynamoDBDocumentClient, PutCommand, DeleteCommand, ScanCommand, GetCommand } from '@aws-sdk/lib-dynamodb';
import { ApiGatewayManagementApiClient, PostToConnectionCommand } from '@aws-sdk/client-apigatewaymanagementapi';

const ddb = DynamoDBDocumentClient.from(new DynamoDBClient({}));
const TABLE = process.env.CONNECTIONS_TABLE;
const ALLOWED = (process.env.ALLOWED_ORIGINS || '').split(',').map(s => s.trim()).filter(Boolean);

export async function handler(event) {
  const route = event.requestContext.routeKey;
  const connectionId = event.requestContext.connectionId;
  const qs = event.queryStringParameters || {};
  if (route === '$connect') {
    // Only real drill rooms may connect: the client always sends a
    // 5-character room code and role driver/warden. Accepting any
    // room/role let junk connections fill the table and squat
    // arbitrary room names.
    const room = String(qs.room || '');
    if (!/^[A-Z0-9]{5}$/.test(room) ||
        (qs.role !== 'driver' && qs.role !== 'warden')) {
      return { statusCode: 400 };
    }
    // CORS lockdown for the socket: a browser always sends Origin on
    // the upgrade; only the deployed site / fallback / localhost may
    // join a room. (Non-browser clients can forge Origin, so this is
    // defence-in-depth alongside the room-code + role checks, not auth.)
    const origin = (event.headers && (event.headers.origin || event.headers.Origin)) || '';
    if (ALLOWED.length && origin && !ALLOWED.includes(origin)) {
      return { statusCode: 403 };
    }
    await ddb.send(new PutCommand({ TableName: TABLE, Item: {
      connectionId, room, role: qs.role,
      ttl: Math.floor(Date.now() / 1000) + 86400 } }));
    return { statusCode: 200 };
  }
  if (route === '$disconnect') {
    await ddb.send(new DeleteCommand({ TableName: TABLE, Key: { connectionId } }));
    return { statusCode: 200 };
  }
  // Real drill messages are a few hundred bytes; cap the payload so a
  // connection cannot amplify 128KB junk to every peer in the room.
  if ((event.body || '').length > 4096) return { statusCode: 400 };
  let msg = {};
  try { msg = JSON.parse(event.body || '{}'); } catch { return { statusCode: 400 }; }
  if (!msg || typeof msg !== 'object' || Array.isArray(msg)) return { statusCode: 400 };
  if (!['state', 'warden', 'join', 'pause', 'restart', 'start', 'left', 'route'].includes(msg.type)) return { statusCode: 400 };
  // Broadcast only to the room this connection actually joined at $connect,
  // never to a room named in the message body (prevents cross-room spoofing).
  const me = await ddb.send(new GetCommand({ TableName: TABLE, Key: { connectionId } }));
  if (!me.Item) return { statusCode: 403 };
  const room = me.Item.room;
  // Enforce the sender's stored role, not just the message-type whitelist:
  // driver state/ended is driver-only, and warden actions (Observe/Verify/
  // Send route, speed/warning/convoy, spotlight) plus the join announce are
  // warden-only. Without this, either connection could spoof the other
  // role's messages to the room (e.g. a driver connection sending a fake
  // "route sent", or a warden connection sending a fake driver "ended").
  // start/pause/restart/left are legitimately sent by both roles.
  if (((msg.type === 'state' || msg.type === 'route') && me.Item.role !== 'driver') ||
      ((msg.type === 'warden' || msg.type === 'join') && me.Item.role !== 'warden')) {
    return { statusCode: 403 };
  }
  let items = [], lastKey;
  do {
    const found = await ddb.send(new ScanCommand({ TableName: TABLE,
      FilterExpression: 'room = :room', ExpressionAttributeValues: { ':room': room },
      ExclusiveStartKey: lastKey }));
    items = items.concat(found.Items || []); lastKey = found.LastEvaluatedKey;
  } while (lastKey);
  const api = new ApiGatewayManagementApiClient({
    endpoint: `https://${event.requestContext.domainName}/${event.requestContext.stage}` });
  const payload = JSON.stringify({ ...msg, room, from: connectionId });
  await Promise.allSettled(items
    .filter((i) => i.connectionId !== connectionId)
    .map(async (i) => {
      try {
        await api.send(new PostToConnectionCommand({
          ConnectionId: i.connectionId, Data: payload }));
      } catch (e) {
        if (e.name === 'GoneException') {
          await ddb.send(new DeleteCommand({
            TableName: TABLE, Key: { connectionId: i.connectionId } }));
        }
      }
    }));
  return { statusCode: 200 };
}
