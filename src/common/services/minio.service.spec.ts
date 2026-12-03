import { ConfigService } from '@nestjs/config';
import { MinioService } from './minio.service';

const makeService = () => {
  const config = {
    get: (key: string) =>
      ({ MINIO_ENDPOINT: 'localhost', MINIO_BUCKET_NAME: 'dev' })[key],
  } as unknown as ConfigService;

  const service = new MinioService(config);
  const client = (
    service as unknown as {
      minioClient: { bucketExists: jest.Mock; putObject: jest.Mock };
    }
  ).minioClient;
  client.bucketExists = jest.fn().mockResolvedValue(true);
  const putObject = jest.fn().mockResolvedValue({ etag: 'abc' });
  client.putObject = putObject;
  return { service, putObject };
};

const signatureError = () =>
  Object.assign(new Error('signature mismatch'), {
    code: 'SignatureDoesNotMatch',
  });

/**
 * Лишний слэш в ключе — это другой объект, и клиент minio-js нормализует такой
 * путь в запросе, из-за чего подпись не сходится, а хранилище отвечает
 * `SignatureDoesNotMatch` на каждый файл пачки выставки (проверено на Silo:
 * ключ `exhibitions/item.txt` записывается, `/exhibitions/item.txt` — уже нет).
 */
describe('MinioService: ключи объектов без лишних слэшей', () => {
  it.each([
    ['/exhibitions/v_raznye_ravnie', 'exhibitions/v_raznye_ravnie'],
    ['exhibitions//v_raznye_ravnie', 'exhibitions/v_raznye_ravnie'],
    ['//exhibitions/v_raznye_ravnie/', 'exhibitions/v_raznye_ravnie'],
    ['exhibitions\\v_raznye_ravnie', 'exhibitions/v_raznye_ravnie'],
  ])('uploadExhibition: %s → %s', async (basePath, expected) => {
    const { service, putObject } = makeService();
    const result = await service.uploadExhibition(
      [
        {
          path: 'index.html',
          getData: () => Buffer.from('<html></html>'),
        },
      ],
      basePath,
    );

    expect(putObject).toHaveBeenCalledWith(
      'dev',
      `${expected}/index.html`,
      expect.any(Buffer),
      expect.any(Number),
      { 'Content-Type': 'text/html' },
    );
    expect(result.mainHtmlPath).toBe(`/dev/${expected}/index.html`);
  });

  it('putObjectAt: лишние слэши в ключе убираются', async () => {
    const { service, putObject } = makeService();

    const url = await service.putObjectAt(
      '//exhibitions/v_raznye_ravnie//cover.jpg',
      Buffer.from('jpg'),
      'image/jpeg',
    );

    expect(putObject).toHaveBeenCalledWith(
      'dev',
      'exhibitions/v_raznye_ravnie/cover.jpg',
      Buffer.from('jpg'),
      3,
      { 'Content-Type': 'image/jpeg' },
    );
    expect(url).toBe('/dev/exhibitions/v_raznye_ravnie/cover.jpg');
  });
});

/**
 * Хранилище изредка отвечает `SignatureDoesNotMatch` на верно подписанный
 * запрос — повтор тем же клиентом проходит. Здесь проверяем, что запись объекта
 * повторяется, а не падает при первом отказе.
 */
describe('MinioService: повтор записи при SignatureDoesNotMatch', () => {
  it('повторяет запрос после SignatureDoesNotMatch и не падает', async () => {
    const { service, putObject } = makeService();
    putObject
      .mockRejectedValueOnce(signatureError())
      .mockRejectedValueOnce(signatureError())
      .mockResolvedValueOnce({ etag: 'abc' });

    const result = await service.putObjectAt(
      'exhibitions/v_raznye_ravnie/data/apple-touch-icon.png',
      Buffer.from('png'),
      'image/png',
    );

    expect(result).toBe(
      '/dev/exhibitions/v_raznye_ravnie/data/apple-touch-icon.png',
    );
    expect(putObject).toHaveBeenCalledTimes(3);
    expect(putObject).toHaveBeenLastCalledWith(
      'dev',
      'exhibitions/v_raznye_ravnie/data/apple-touch-icon.png',
      Buffer.from('png'),
      3,
      { 'Content-Type': 'image/png' },
    );
  });

  it('не повторяет другие ошибки хранилища', async () => {
    const { service, putObject } = makeService();
    putObject.mockRejectedValueOnce(
      Object.assign(new Error('denied'), { code: 'AccessDenied' }),
    );

    await expect(
      service.putObjectAt('x.png', Buffer.from('png'), 'image/png'),
    ).rejects.toMatchObject({ code: 'AccessDenied' });
    expect(putObject).toHaveBeenCalledTimes(1);
  });

  it('сдаётся после исчерпания попыток и отдаёт исходную ошибку', async () => {
    const { service, putObject } = makeService();
    putObject.mockRejectedValue(signatureError());

    await expect(
      service.putObjectAt('x.png', Buffer.from('png'), 'image/png'),
    ).rejects.toMatchObject({ code: 'SignatureDoesNotMatch' });
    expect(putObject).toHaveBeenCalledTimes(6);
  });
});
