import { BookDockGateway } from './book-dock.gateway';
import { AuthenticatorService } from '../auth/authenticator.service';

function makeGateway() {
  const jwtService = { verify: vi.fn() };
  const authService = { validateSessionUser: vi.fn() };
  const gateway = new BookDockGateway(new AuthenticatorService(jwtService as never, authService as never, {} as never, { publicDemo: false }) as any);
  return { gateway, jwtService, authService };
}

describe('BookDockGateway', () => {
  it('disconnects sockets when auth token is missing', async () => {
    const { gateway } = makeGateway();
    const client = {
      id: 'socket-1',
      handshake: { auth: {} },
      data: {},
      emit: vi.fn(),
      disconnect: vi.fn(),
    } as any;

    await gateway.handleConnection(client);

    expect(client.disconnect).toHaveBeenCalledTimes(1);
  });

  it('disconnects sockets when user cannot be validated', async () => {
    const { gateway, jwtService, authService } = makeGateway();
    jwtService.verify.mockReturnValue({ sub: 8, ver: 3 });
    authService.validateSessionUser.mockResolvedValue(null);
    const client = {
      id: 'socket-2',
      handshake: { auth: { token: 'jwt' } },
      data: {},
      emit: vi.fn(),
      disconnect: vi.fn(),
    } as any;

    await gateway.handleConnection(client);

    expect(authService.validateSessionUser).toHaveBeenCalledWith(8, 3, 'legacy', undefined);
    expect(client.disconnect).toHaveBeenCalledTimes(1);
  });

  it('stores validated user on socket data and keeps socket connected', async () => {
    const { gateway, jwtService, authService } = makeGateway();
    const user = { id: 9, isSuperuser: false, permissions: [] };
    jwtService.verify.mockReturnValue({ sub: 9, ver: 4 });
    authService.validateSessionUser.mockResolvedValue(user);
    const client = {
      id: 'socket-3',
      handshake: { auth: { token: 'jwt' } },
      data: {},
      join: vi.fn(),
      emit: vi.fn(),
      disconnect: vi.fn(),
    } as any;

    await gateway.handleConnection(client);

    expect(client.data.user).toEqual(user);
    expect(client.join).toHaveBeenCalledWith('user:9');
    expect(client.disconnect).not.toHaveBeenCalled();
  });

  it('broadcasts an invalidation event without leaking a global summary', () => {
    const { gateway } = makeGateway();
    const emit = vi.fn();
    gateway.server = { emit } as any;

    gateway.emitChanged();

    expect(emit).toHaveBeenCalledWith('book-dock:changed');
  });

  it('sends filing progress only to the person filing', () => {
    const { gateway } = makeGateway();
    const roomEmit = vi.fn();
    const to = vi.fn().mockReturnValue({ emit: roomEmit });
    const emit = vi.fn();
    gateway.server = { emit, to } as any;
    const progress = { runId: 'r1', status: 'filing' as const, total: 3, done: 1, failed: 0, currentTitle: 'Dune' };

    gateway.emitFiling(9, progress);

    expect(to).toHaveBeenCalledWith('user:9');
    expect(roomEmit).toHaveBeenCalledWith('book-dock:filing', progress);
    expect(emit).not.toHaveBeenCalled();
  });
});
