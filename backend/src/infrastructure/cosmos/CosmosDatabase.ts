import { Container, CosmosClient } from '@azure/cosmos';
import https from 'node:https';

export interface CosmosContainers {
  usersContainer: Container;
  eventsBookingsContainer: Container;
  eventCodesContainer: Container;
}

export interface CosmosConfig {
  endpoint: string;
  key: string;
  databaseId: string;
  allowSelfSigned?: boolean;
}

/**
 * Initializes the Azure Cosmos DB client, database, and required containers.
 */
export async function initCosmosContainers(config: CosmosConfig): Promise<CosmosContainers> {
  const client = new CosmosClient({
    endpoint: config.endpoint,
    key: config.key,
    ...(config.allowSelfSigned
      ? { agent: new https.Agent({ rejectUnauthorized: false }) }
      : {}),
  });

  const { database } = await client.databases.createIfNotExists({
    id: config.databaseId,
  });

  const [{ container: usersContainer }, { container: eventsBookingsContainer }, { container: eventCodesContainer }] =
    await Promise.all([
      database.containers.createIfNotExists({
        id: 'users',
        partitionKey: { paths: ['/id'] },
      }),
      database.containers.createIfNotExists({
        id: 'events_bookings',
        partitionKey: { paths: ['/eventId'] },
      }),
      database.containers.createIfNotExists({
        id: 'event_codes',
        partitionKey: { paths: ['/id'] },
      }),
    ]);

  return {
    usersContainer,
    eventsBookingsContainer,
    eventCodesContainer,
  };
}
