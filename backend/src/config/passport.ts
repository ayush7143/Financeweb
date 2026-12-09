import passport from 'passport';
import { Strategy as GoogleStrategy } from 'passport-google-oauth20';
import { env } from './env';
import { User } from '../models';
import { logger } from './logger';

export function configurePassport(): void {
  if (env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET) {
    passport.use(
      new GoogleStrategy(
        {
          clientID: env.GOOGLE_CLIENT_ID,
          clientSecret: env.GOOGLE_CLIENT_SECRET,
          callbackURL: env.GOOGLE_CALLBACK_URL,
        },
        async (_accessToken, _refreshToken, profile, done) => {
          try {
            const primaryEmail = profile.emails?.[0];
            const email = primaryEmail?.value?.toLowerCase().trim();
            if (!email) {
              return done(new Error('Google profile did not provide an email address'));
            }
            if (primaryEmail && 'verified' in primaryEmail && primaryEmail.verified === false) {
              return done(new Error('Google email address is not verified'));
            }

            let user = await User.findOne({ googleId: profile.id });
            if (user) {
              if (user.status !== 'active') {
                return done(new Error('Account is suspended or inactive'));
              }
              user.lastLoginAt = new Date();
              await user.save();
              return done(null, user);
            }

            user = await User.findOne({ email });
            if (user) {
              if (user.status !== 'active') {
                return done(new Error('Account is suspended or inactive'));
              }
              user.googleId = profile.id;
              if (!user.avatarUrl && profile.photos?.[0]?.value) {
                user.avatarUrl = profile.photos[0].value;
              }
              user.lastLoginAt = new Date();
              await user.save();
              return done(null, user);
            }

            const newUser = await User.create({
              name: profile.displayName || email.split('@')[0],
              email,
              googleId: profile.id,
              authProvider: 'google',
              isSuperAdmin: false,
              primaryAccountType: 'individual',
              onboardingCompleted: false,
              status: 'active',
              avatarUrl: profile.photos?.[0]?.value,
              lastLoginAt: new Date(),
            });

            return done(null, newUser);
          } catch (error) {
            return done(error as Error);
          }
        }
      )
    );
  } else {
    logger.info('Google OAuth not configured (missing GOOGLE_CLIENT_ID/GOOGLE_CLIENT_SECRET)');
  }
}
