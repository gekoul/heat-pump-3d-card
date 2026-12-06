import type { Separator } from '../config';

export const SEPARATOR_PLUMBING: Record<Separator, { supply: string; return: string; description: string }> = {
  buffer_2: {
    supply: 'M 68 45 H 292 M 180 45 V 60',
    return: 'M 68 131 H 292 M 180 131 V 116',
    description: 'Shared supply tee and shared return tee. The buffer connects at both tees.',
  },
  buffer_3: {
    supply: 'M 68 45 H 292 M 180 45 V 60',
    return: 'M 68 131 H 121 V 97 H 145 M 292 131 H 239 V 101 H 215',
    description: 'Shared supply tee. The source return and distribution return connect separately to the lower buffer.',
  },
  buffer: {
    supply: 'M 68 45 H 121 V 72 H 145 M 292 45 H 239 V 72 H 215',
    return: 'M 68 131 H 121 V 101 H 145 M 292 131 H 239 V 101 H 215',
    description: 'Separate supply and return connections for the heat pump and the distribution circuit.',
  },
  header: {
    supply: 'M 68 45 H 121 V 72 H 145 M 292 45 H 239 V 72 H 215',
    return: 'M 68 131 H 121 V 101 H 145 M 292 131 H 239 V 101 H 215',
    description: 'Separate supply and return connections on either side of the low-loss header.',
  },
};
