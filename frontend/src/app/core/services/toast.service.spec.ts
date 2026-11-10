import { ToastService } from './toast.service';

describe('ToastService', () => {
  let service: ToastService;

  beforeEach(() => {
    jasmine.clock().install();
    service = new ToastService();
  });

  afterEach(() => {
    jasmine.clock().uninstall();
  });

  it('adds a toast with its kind and message', () => {
    const id = service.error('Nope');
    expect(service.toasts()).toEqual([{ id, kind: 'error', message: 'Nope' }]);
  });

  it('removes a toast when it is dismissed', () => {
    const id = service.info('Hello');
    service.dismiss(id);
    expect(service.toasts()).toEqual([]);
  });

  it('dismisses a success toast after four seconds', () => {
    service.success('Saved');
    jasmine.clock().tick(3999);
    expect(service.toasts().length).toBe(1);
    jasmine.clock().tick(1);
    expect(service.toasts().length).toBe(0);
  });

  it('keeps an error on screen longer than a success', () => {
    service.error('Failed');
    jasmine.clock().tick(4000);
    expect(service.toasts().length).toBe(1);
    jasmine.clock().tick(4000);
    expect(service.toasts().length).toBe(0);
  });

  it('keeps a toast with no duration until it is dismissed', () => {
    const id = service.show('info', 'Sticky', 0);
    jasmine.clock().tick(60_000);
    expect(service.toasts().length).toBe(1);
    service.dismiss(id);
    expect(service.toasts().length).toBe(0);
  });

  it('does not stack an identical message', () => {
    const first = service.error('Cannot reach the server.');
    const second = service.error('Cannot reach the server.');
    expect(second).toBe(first);
    expect(service.toasts().length).toBe(1);
  });

  it('restarts the timer when a message repeats', () => {
    service.error('Cannot reach the server.');
    jasmine.clock().tick(7000);
    service.error('Cannot reach the server.');
    jasmine.clock().tick(7000);
    expect(service.toasts().length).toBe(1);
    jasmine.clock().tick(1000);
    expect(service.toasts().length).toBe(0);
  });

  it('shows at most four toasts, dropping the oldest', () => {
    for (let i = 1; i <= 5; i++) {
      service.info(`Message ${i}`);
    }
    expect(service.toasts().map((t) => t.message)).toEqual([
      'Message 2',
      'Message 3',
      'Message 4',
      'Message 5',
    ]);
  });
});
