import { Module } from '@nestjs/common';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { UserModule } from './user/user.module';
import { PostsModule } from './posts/posts.module';
import { DepartmentsModule } from './departments/departments.module';
import { TagsModule } from './tags/tags.module';
import { FilesModule } from './files/files.module';
import { MainSliderModule } from './main-slider/main-slider.module';
import { NavigationItemModule } from './navigation-item/navigation-item.module';
import { AuthModule } from './auth/auth.module';
import { TypeOrmModule } from '@nestjs/typeorm';
import { PrismaService } from './prisma.service';
import { MigrationModule } from './migration/migration.module';
import { EventModule } from './event/event.module';
import { LibraryExhibitionModule } from './library-exhibition/library-exhibition.module';
import { PrismaModule } from './prisma.module';
import { BookModule } from './book/book.module';
import { BookCategoryModule } from './book-category/book-category.module';
import { PodcastsModule } from './podcasts/podcasts.module';
import { NotificationModule } from './notification/notification.module';
import { PageModule } from './page/page.module';
import { GamesModule } from './games/games.module';
import { ComicsModule } from './comics/comics.module';
import { AchievementsModule } from './achievements/achievements.module';
import { ClubsModule } from './clubs/clubs.module';
import { MapPointModule } from './map-point/map-point.module';
import { AuditLogModule } from './audit-log/audit-log.module';
import { ShortLinkModule } from './short-link/short-link.module';
import { FeedbackModule } from './feedback/feedback.module';
import { LinkCheckModule } from './link-check/link-check.module';
import { MetricsModule } from './metrics/metrics.module';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: '.env',
    }),
    UserModule,
    PostsModule,
    DepartmentsModule,
    TagsModule,
    FilesModule,
    MainSliderModule,
    NavigationItemModule,
    AuthModule,
    PrismaModule,
    TypeOrmModule.forRootAsync({
      name: 'sourceDB',
      useFactory: (config: ConfigService) => ({
        type: 'mysql',
        host: config.get('SOURCE_DB_HOST'),
        port: config.get('SOURCE_DB_PORT'),
        username: config.get('SOURCE_DB_USERNAME'),
        password: config.get('SOURCE_DB_PASSWORD'),
        database: config.get('SOURCE_DB_NAME'),
        entities: [__dirname + '/**/*.entity{.ts,.js}'],
        synchronize: false,
        logging: true,
      }),
      inject: [ConfigService],
    }),
    MigrationModule,
    EventModule,
    LibraryExhibitionModule,
    BookModule,
    BookCategoryModule,
    PodcastsModule,
    NotificationModule,
    PageModule,
    GamesModule,
    ComicsModule,
    AchievementsModule,
    ClubsModule,
    MapPointModule,
    AuditLogModule,
    ShortLinkModule,
    FeedbackModule,
    LinkCheckModule,
    MetricsModule,
  ],
  controllers: [AppController],
  providers: [AppService, PrismaService],
})
export class AppModule {}
